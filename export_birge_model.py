"""Export the selected scikit-learn text classifier for Birge's Node runtime."""

import json
import sys

from sklearn.linear_model import LogisticRegression

from model import ROOT, build_models, load_data, select_model


def main() -> None:
    data, _ = load_data()
    train = data[data["split"] == "train"]
    models = build_models()
    selected, _ = select_model(train, models)
    pipeline = models[selected].fit(train["text"], train["label"])
    vectorizer = pipeline.named_steps["tfidf"]
    classifier = pipeline.named_steps["classifier"]
    if not isinstance(classifier, LogisticRegression):
        raise ValueError("Birge's exporter currently supports Logistic Regression.")

    features = {
        word: [float(vectorizer.idf_[index]), *classifier.coef_[:, index].tolist()]
        for word, index in vectorizer.vocabulary_.items()
    }
    casefold = {}
    for codepoint in range(sys.maxunicode + 1):
        character = chr(codepoint)
        folded = character.casefold()
        if folded != character:
            casefold[character] = folded

    artifact = {
        "labels": classifier.classes_.tolist(),
        "intercepts": classifier.intercept_.tolist(),
        "features": features,
        "casefold": casefold,
    }
    target = ROOT / "birge" / "lib" / "ml" / "bug-report-model.json"
    target.write_text(
        json.dumps(artifact, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
