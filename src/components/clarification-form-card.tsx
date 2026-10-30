"use client";

import { useState } from "react";
import { Check, Send } from "lucide-react";
import type { ClarificationForm } from "@/types/chat";

interface Props {
  form: ClarificationForm;
  disabled?: boolean;
  onSubmit: (answers: Record<string, string>) => void;
}

export function ClarificationFormCard({ form, disabled = false, onSubmit }: Props) {
  const [answers, setAnswers] = useState<Record<string, string>>({});

  function toggle(questionId: string, option: string) {
    setAnswers((current) => {
      const selected = (current[questionId] ?? "").split("||").filter(Boolean);
      const next = selected.includes(option)
        ? selected.filter((item) => item !== option)
        : [...selected, option];
      return { ...current, [questionId]: next.join("||") };
    });
  }

  const requiredAnswered = form.questions.every((question) =>
    !question.required || Boolean(answers[question.id]?.trim())
  );

  return (
    <section className="clarification-card" aria-label="Perguntas para personalizar a solicitação">
      <div className="clarification-heading">
        <div>
          <h2>{form.title}</h2>
          <p>{form.description}</p>
        </div>
        <span>{form.questions.length} {form.questions.length === 1 ? "pergunta" : "perguntas"}</span>
      </div>
      <div className="clarification-questions">
        {form.questions.map((question, index) => (
          <fieldset className="clarification-question" key={question.id}>
            <legend><span>{index + 1}.</span> {question.label}</legend>
            {question.description && <p>{question.description}</p>}
            {question.type === "multiple" ? (
              <div className="clarification-options">
                {(question.options ?? []).map((option) => {
                  const selected = (answers[question.id] ?? "").split("||").includes(option);
                  return (
                    <button
                      key={option}
                      type="button"
                      className={`clarification-option${selected ? " selected" : ""}`}
                      onClick={() => toggle(question.id, option)}
                      disabled={disabled}
                      aria-pressed={selected}
                    >
                      <span className="option-check">{selected && <Check size={13} />}</span>
                      {option}
                    </button>
                  );
                })}
              </div>
            ) : (
              <input
                className="clarification-input"
                value={answers[question.id] ?? ""}
                onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))}
                placeholder="Digite sua resposta..."
                disabled={disabled}
              />
            )}
          </fieldset>
        ))}
      </div>
      <div className="clarification-footer">
        <span>Você pode selecionar mais de uma opção.</span>
        <button type="button" onClick={() => onSubmit(Object.fromEntries(form.questions.map((question) => [
          question.label,
          (answers[question.id] ?? "").split("||").filter(Boolean).join(", "),
        ])))} disabled={disabled || !requiredAnswered}>
          Continuar <Send size={14} />
        </button>
      </div>
    </section>
  );
}
