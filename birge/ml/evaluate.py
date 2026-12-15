from __future__ import annotations

import argparse
import json
import re
import unicodedata
from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline


ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "ml" / "data" / "report_examples.csv"
PREDICTIONS_PATH = ROOT / "ml" / "data" / "production_predictions.csv"
OUTPUT_PATH = ROOT / "ml" / "results"
LABELS = ["threat", "fraud", "spam", "abuse", "other"]
REQUIRED_COLUMNS = ["split", "text", "label", "language", "source"]


def normalize_text(value: str) -> str:
    value = unicodedata.normalize("NFKC", value).casefold()
    value = value.replace("ё", "е").replace("’", "'").replace("‘", "'")
    return re.sub(r"\s+", " ", value).strip()


def load_dataset(path: Path) -> tuple[pd.DataFrame, dict[str, object]]:
    raw = pd.read_csv(path, dtype=str, keep_default_na=False)
    missing_columns = sorted(set(REQUIRED_COLUMNS) - set(raw.columns))
    if missing_columns:
        raise ValueError(f"Dataset is missing columns: {', '.join(missing_columns)}")

    missing = {
        column: int(raw[column].astype(str).str.strip().eq("").sum())
        for column in REQUIRED_COLUMNS
    }
    valid = raw.copy()
    for column in ("split", "text", "label"):
        valid = valid[valid[column].astype(str).str.strip().ne("")]
    valid["language"] = valid["language"].replace("", "unknown").fillna("unknown")
    valid["text"] = valid["text"].map(normalize_text)
    valid["label"] = valid["label"].str.strip()
    valid["split"] = valid["split"].str.strip()
    rows_after_required_filter = len(valid)

    unknown_labels = sorted(set(valid["label"]) - set(LABELS))
    if unknown_labels:
        raise ValueError(f"Unknown labels: {', '.join(unknown_labels)}")
    if set(valid["split"]) != {"train", "test"}:
        raise ValueError("Dataset must contain both train and test splits.")

    conflicts = valid.groupby(["split", "text"])["label"].nunique()
    if (conflicts > 1).any():
        raise ValueError("The same normalized text has conflicting labels.")

    before_deduplication = len(valid)
    valid = valid.drop_duplicates(subset=["split", "text", "label"], keep="first").reset_index(drop=True)
    train_texts = set(valid.loc[valid["split"] == "train", "text"])
    test_texts = set(valid.loc[valid["split"] == "test", "text"])
    overlap = train_texts & test_texts
    if overlap:
        raise ValueError(f"Train/test leakage: {len(overlap)} normalized text(s) overlap.")

    summary: dict[str, object] = {
        "rows_raw": int(len(raw)),
        "rows_after_required_field_filter": int(rows_after_required_filter),
        "rows_after_cleaning": int(len(valid)),
        "duplicates_removed": int(before_deduplication - len(valid)),
        "missing_or_blank_values": missing,
        "missing_text_or_label_or_split_rows_dropped": int(len(raw) - before_deduplication),
        "language_missing_values_filled_as_unknown": missing["language"],
        "class_counts": {
            split: {label: int(count) for label, count in
                    valid[valid["split"] == split]["label"].value_counts().reindex(LABELS, fill_value=0).items()}
            for split in ("train", "test")
        },
        "language_counts": {
            split: {language: int(count) for language, count in
                    valid[valid["split"] == split]["language"].value_counts().sort_index().items()}
            for split in ("train", "test")
        },
        "text_length_characters": {
            split: {
                "min": int(valid[valid["split"] == split]["text"].str.len().min()),
                "median": float(valid[valid["split"] == split]["text"].str.len().median()),
                "max": int(valid[valid["split"] == split]["text"].str.len().max()),
            }
            for split in ("train", "test")
        },
    }
    return valid, summary


def make_model(classifier: object) -> Pipeline:
    return Pipeline([
        ("tfidf", TfidfVectorizer(
            lowercase=False,
            analyzer="word",
            token_pattern=r"(?u)\b\w+\b",
            ngram_range=(1, 2),
            sublinear_tf=True,
        )),
        ("classifier", classifier),
    ])


def evaluate_predictions(
    name: str,
    expected: list[str],
    predicted: list[str],
    languages: list[str],
) -> tuple[dict[str, object], dict[str, object]]:
    metrics: dict[str, object] = {
        "model": name,
        "samples": len(expected),
        "accuracy": float(accuracy_score(expected, predicted)),
        "macro_precision": float(precision_score(expected, predicted, labels=LABELS, average="macro", zero_division=0)),
        "macro_recall": float(recall_score(expected, predicted, labels=LABELS, average="macro", zero_division=0)),
        "macro_f1": float(f1_score(expected, predicted, labels=LABELS, average="macro", zero_division=0)),
        "weighted_f1": float(f1_score(expected, predicted, labels=LABELS, average="weighted", zero_division=0)),
    }
    details = {
        "classification_report": classification_report(
            expected, predicted, labels=LABELS, output_dict=True, zero_division=0
        ),
        "confusion_matrix": confusion_matrix(expected, predicted, labels=LABELS).tolist(),
        "per_language_accuracy": {
            language: float(accuracy_score(
                [actual for actual, current in zip(expected, languages) if current == language],
                [guess for guess, current in zip(predicted, languages) if current == language],
            ))
            for language in sorted(set(languages))
        },
    }
    return metrics, details


def save_eda_chart(data: pd.DataFrame, output_directory: Path) -> None:
    train = data[data["split"] == "train"]
    test = data[data["split"] == "test"]
    figure, axes = plt.subplots(1, 2, figsize=(12, 4.5))
    train_counts = train["label"].value_counts().reindex(LABELS, fill_value=0)
    test_counts = test["label"].value_counts().reindex(LABELS, fill_value=0)
    positions = range(len(LABELS))
    axes[0].bar([position - 0.2 for position in positions], train_counts, width=0.4, label="Train")
    axes[0].bar([position + 0.2 for position in positions], test_counts, width=0.4, label="Test")
    axes[0].set_xticks(list(positions), LABELS, rotation=25, ha="right")
    axes[0].set_title("Labeled examples by class")
    axes[0].set_ylabel("Examples")
    axes[0].legend()

    language_counts = pd.crosstab(train["language"], train["label"]).reindex(columns=LABELS, fill_value=0)
    language_counts.plot(kind="bar", stacked=True, ax=axes[1])
    axes[1].set_title("Training examples by language")
    axes[1].set_ylabel("Examples")
    axes[1].set_xlabel("")
    axes[1].tick_params(axis="x", rotation=0)
    figure.tight_layout()
    figure.savefig(output_directory / "eda_distribution.png", dpi=160)
    plt.close(figure)


def save_comparison_chart(metrics: pd.DataFrame, output_directory: Path) -> None:
    chart = metrics.set_index("model")[["accuracy", "macro_f1"]]
    axes = chart.plot(kind="bar", figsize=(10, 5), ylim=(0, 1), rot=20)
    axes.set_title("Held-out model comparison")
    axes.set_ylabel("Score")
    axes.legend(["Accuracy", "Macro F1"])
    axes.figure.tight_layout()
    axes.figure.savefig(output_directory / "model_comparison.png", dpi=160)
    plt.close(axes.figure)


def save_confusion_chart(name: str, matrix: list[list[int]], output_directory: Path) -> None:
    figure, axis = plt.subplots(figsize=(6, 5))
    image = axis.imshow(matrix, cmap="Blues")
    axis.set_xticks(range(len(LABELS)), LABELS, rotation=30, ha="right")
    axis.set_yticks(range(len(LABELS)), LABELS)
    axis.set_xlabel("Predicted")
    axis.set_ylabel("Actual")
    axis.set_title(f"Confusion matrix: {name}")
    for row, values in enumerate(matrix):
        for column, value in enumerate(values):
            axis.text(column, row, str(value), ha="center", va="center")
    figure.colorbar(image, ax=axis, label="Examples")
    figure.tight_layout()
    figure.savefig(output_directory / f"confusion_matrix_{name.lower().replace(' ', '_')}.png", dpi=160)
    plt.close(figure)


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare, explore, and evaluate Birge report classifiers.")
    parser.add_argument("--data", type=Path, default=DATA_PATH)
    parser.add_argument("--production-predictions", type=Path, default=PREDICTIONS_PATH)
    parser.add_argument("--output", type=Path, default=OUTPUT_PATH)
    args = parser.parse_args()

    data, eda = load_dataset(args.data)
    train = data[data["split"] == "train"]
    test = data[data["split"] == "test"]
    x_train = train["text"].tolist()
    y_train = train["label"].tolist()
    x_test = test["text"].tolist()
    y_test = test["label"].tolist()
    languages = test["language"].tolist()
    args.output.mkdir(parents=True, exist_ok=True)

    models = {
        "Majority baseline": DummyClassifier(strategy="most_frequent"),
        "Multinomial Naive Bayes": MultinomialNB(alpha=0.5),
        "Logistic Regression": LogisticRegression(max_iter=2000, class_weight="balanced", random_state=42),
    }
    all_metrics: list[dict[str, object]] = []
    details: dict[str, object] = {"labels": LABELS}
    predictions: dict[str, list[str]] = {}

    for name, classifier in models.items():
        model = make_model(classifier)
        model.fit(x_train, y_train)
        predicted = model.predict(x_test).tolist()
        predictions[name] = predicted
        result, model_details = evaluate_predictions(name, y_test, predicted, languages)
        all_metrics.append(result)
        details[name] = model_details

    production = pd.read_csv(args.production_predictions, dtype=str, keep_default_na=False)
    production["normalized_text"] = production["text"].map(normalize_text)
    production_by_text = production.set_index("normalized_text")
    if set(test["text"]) != set(production_by_text.index):
        raise ValueError("Production predictions do not match the held-out dataset.")
    production = production_by_text.loc[test["text"]]
    production_predicted = [
        prediction if confident.lower() == "true" else "other"
        for prediction, confident in zip(production["prediction"], production["confident"])
    ]
    predictions["Birge production model"] = production_predicted
    production_metrics, production_details = evaluate_predictions(
        "Birge production model", y_test, production_predicted, languages
    )
    all_metrics.append(production_metrics)
    details["Birge production model"] = production_details

    metrics_frame = pd.DataFrame(all_metrics)
    metrics_frame.to_csv(args.output / "model_comparison.csv", index=False)
    with (args.output / "eda_summary.json").open("w", encoding="utf-8") as file:
        json.dump(eda, file, ensure_ascii=False, indent=2)
    with (args.output / "evaluation_details.json").open("w", encoding="utf-8") as file:
        json.dump(details, file, ensure_ascii=False, indent=2)

    errors = []
    for model_name, guesses in predictions.items():
        for row, guess in zip(test.itertuples(index=False), guesses):
            if row.label != guess:
                errors.append({
                    "model": model_name,
                    "language": row.language,
                    "text": row.text,
                    "actual": row.label,
                    "predicted": guess,
                })
    pd.DataFrame(errors, columns=["model", "language", "text", "actual", "predicted"]).to_csv(
        args.output / "misclassifications.csv", index=False
    )

    save_eda_chart(data, args.output)
    save_comparison_chart(metrics_frame, args.output)
    best_model = metrics_frame.sort_values(["macro_f1", "accuracy"], ascending=False).iloc[0]["model"]
    save_confusion_chart(best_model, details[best_model]["confusion_matrix"], args.output)
    print(metrics_frame.to_string(index=False, float_format=lambda value: f"{value:.3f}"))
    print(f"\nSaved EDA, evaluation, errors, and plots to {args.output}")


if __name__ == "__main__":
    main()
