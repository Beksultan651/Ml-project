"""Деректерді зерттеу, модельдерді салыстыру және тест нәтижелерін сақтау."""

import json

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    ConfusionMatrixDisplay,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)

from model import LABELS, ROOT, build_models, load_data, select_model

RESULTS = ROOT / "results"


def write_eda(train: pd.DataFrame, test: pd.DataFrame, audit: dict) -> None:
    counts = pd.DataFrame({
        "train": train["label"].value_counts(),
        "test": test["label"].value_counts(),
    }).reindex(LABELS)
    lengths = {
        name: frame["normalized"].str.len()
        for name, frame in (("train", train), ("test", test))
    }
    eda = {
        **audit,
        "class_counts": counts.to_dict(),
        "text_length_characters": {
            name: series.describe().to_dict() for name, series in lengths.items()
        },
    }
    (RESULTS / "eda.json").write_text(json.dumps(eda, indent=2) + "\n", encoding="utf-8")

    figure, (classes, distribution) = plt.subplots(1, 2, figsize=(9, 3.6), layout="constrained")
    counts.plot.bar(ax=classes, rot=0, color=["#2563eb", "#84cc16"])
    classes.set(title="Reports by category", ylabel="Number of reports")
    distribution.hist(
        [lengths["train"], lengths["test"]], bins=10,
        color=["#2563eb", "#84cc16"], label=["train", "test"],
    )
    distribution.set(title="Report length", xlabel="Characters", ylabel="Number of reports")
    distribution.legend()
    figure.savefig(RESULTS / "eda.png", dpi=160)
    plt.close(figure)


def main() -> None:
    data, audit = load_data()
    train = data[data["split"] == "train"]
    test = data[data["split"] == "test"]
    RESULTS.mkdir(exist_ok=True)
    write_eda(train, test, audit)

    models = build_models()
    selected, cv_scores = select_model(train, models)
    expected = test["label"]
    rows = []
    errors = []
    for name, pipeline in models.items():
        pipeline.fit(train["text"], train["label"])
        predicted = pipeline.predict(test["text"])
        rows.append({
            "model": name,
            "cv_macro_f1": cv_scores[name],
            "test_accuracy": accuracy_score(expected, predicted),
            "test_macro_precision": precision_score(expected, predicted, average="macro", zero_division=0),
            "test_macro_recall": recall_score(expected, predicted, average="macro", zero_division=0),
            "test_macro_f1": f1_score(expected, predicted, average="macro"),
        })
        errors.extend(
            {"model": name, "id": row.id, "text": row.text, "actual": row.label, "predicted": guess}
            for row, guess in zip(test.itertuples(index=False), predicted, strict=True)
            if row.label != guess
        )
        if name == selected:
            matrix = confusion_matrix(expected, predicted, labels=list(LABELS))
            report = classification_report(
                expected, predicted, labels=list(LABELS), output_dict=True, zero_division=0,
            )

    metrics = pd.DataFrame(rows)
    metrics.to_csv(RESULTS / "model_comparison.csv", index=False, float_format="%.6f")
    pd.DataFrame(errors, columns=["model", "id", "text", "actual", "predicted"]).to_csv(
        RESULTS / "misclassifications.csv", index=False,
    )
    summary = {
        "selected_model": selected,
        "train_size": len(train),
        "test_size": len(test),
        "labels": list(LABELS),
        "confusion_matrix": matrix.tolist(),
        "classification_report": report,
    }
    (RESULTS / "test_summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    figure, axes = plt.subplots(figsize=(5, 4), layout="constrained")
    ConfusionMatrixDisplay(matrix, display_labels=list(LABELS)).plot(
        ax=axes, cmap="Blues", colorbar=False,
    )
    axes.set_title(f"Holdout test · {selected}")
    figure.savefig(RESULTS / "confusion_matrix.png", dpi=160)
    plt.close(figure)

    print(metrics.to_string(index=False, float_format=lambda value: f"{value:.3f}"))
    print(f"Selected on training folds: {selected}. Holdout size: {len(test)}.")


if __name__ == "__main__":
    main()
