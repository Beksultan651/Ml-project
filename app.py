"""Ақау өтінімінің мәтіні бойынша санат ұсынатын Streamlit прототипі."""

import streamlit as st

from model import DATA_PATH, LABELS, build_models, load_data, select_model


@st.cache_resource
def load_classifier(data_version: int):
    """Rebuild the cached classifier when the dataset timestamp changes."""
    data, _ = load_data()
    train = data[data["split"] == "train"]
    models = build_models()
    selected, _ = select_model(train, models)
    return selected, models[selected].fit(train["text"], train["label"])


st.set_page_config(page_title="Ақау өтінімдерін жіктеу", layout="centered")
st.title("Ақау өтінімдерін жіктеу")
st.write("Өтінімнің мәтінін енгіз. Модель интерфейс, сервер немесе дерекқор санатын ұсынады.")

with st.form("report"):
    text = st.text_area(
        "Ақау сипаттамасы",
        placeholder="Мысалы, мәзір телефон экранында Сақтау батырмасын жауып тұр.",
        max_chars=2000,
        height=150,
    )
    submitted = st.form_submit_button("Санатты анықтау", type="primary")

if submitted:
    if not text.strip():
        st.warning("Ақау сипаттамасын енгіз.")
    else:
        name, pipeline = load_classifier(DATA_PATH.stat().st_mtime_ns)
        if pipeline.named_steps["tfidf"].transform([text]).nnz == 0:
            st.warning("Мәтінде модель танитын сөздер жоқ. Ақау қай кезде шыққанын нақтылап жаз.")
        else:
            label = pipeline.predict([text])[0]
            st.success(f"Ұсынылған санат — {LABELS[label]}")
            st.caption(f"{name} · TF-IDF · синтетикалық деректермен оқытылған.")
