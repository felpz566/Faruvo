"use client";

import { useState } from "react";
import {
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  FilePlus2,
  FileSearch,
  FileText,
  Globe2,
  LoaderCircle,
  Pencil,
  Search,
  Terminal,
  Trash2,
  Wrench,
} from "lucide-react";
import type { ActivityEvent, ActivityType } from "@/types/activity";

interface LiveActivityProps {
  events: ActivityEvent[];
  title?: string;
}

const activityIcons: Record<ActivityType, typeof BrainCircuit> = {
  thinking: BrainCircuit,
  searching: Globe2,
  reading: FileSearch,
  creating: FilePlus2,
  editing: Pencil,
  deleting: Trash2,
  executing: Terminal,
  generating: FileText,
  completed: Check,
  error: CircleAlert,
};

function formatTime(timestamp: number) {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(timestamp);
}

export function LiveActivity({ events, title = "Atividade" }: LiveActivityProps) {
  const [expanded, setExpanded] = useState(true);

  if (events.length === 0) return null;

  const running = events.some((event) => event.status === "running");
  const latest = [...events].reverse().find((event) => event.status === "running") ?? events[events.length - 1];

  return (
    <section className="activity-card" aria-live="polite" aria-label="Atividades do Faruvo">
      <button
        className="activity-heading"
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
      >
        <span className={`activity-state-dot ${running ? "is-running" : "is-done"}`} />
        <span className="activity-heading-copy">
          <strong>{title}</strong>
          <span>{latest.message}</span>
        </span>
        <span className="activity-heading-status">
          {running ? "Em andamento" : "Finalizado"}
        </span>
        {expanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
      </button>

      {expanded && (
        <div className="activity-list">
          {events.map((event, index) => {
            const Icon = activityIcons[event.type] ?? Wrench;
            const isLast = index === events.length - 1;
            return (
              <div className="activity-item" key={event.id}>
                <div className={`activity-icon ${event.status}`}>
                  {event.status === "running" ? (
                    <LoaderCircle className="spin" size={16} />
                  ) : (
                    <Icon size={16} />
                  )}
                </div>
                <div className="activity-content">
                  <div className="activity-message-row">
                    <span className="activity-message">{event.message}</span>
                    <time>{formatTime(event.timestamp)}</time>
                  </div>
                  {event.target && <code className="activity-target">{event.target}</code>}
                  {event.detail && <p>{event.detail}</p>}
                  {event.status === "failed" && <span className="activity-error">Não foi possível concluir esta etapa.</span>}
                </div>
                {!isLast && <span className="activity-connector" />}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
