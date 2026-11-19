"use client";

import {
  BrainCircuit,
  Check,
  CircleAlert,
  FilePlus2,
  FileSearch,
  FileText,
  Globe2,
  LoaderCircle,
  Pencil,
  Terminal,
  Trash2,
  Wrench,
} from "lucide-react";
import type { ActivityEvent, ActivityType } from "@/types/activity";

interface LiveActivityProps {
  events: ActivityEvent[];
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

export function LiveActivity({ events }: LiveActivityProps) {
  if (events.length === 0) return null;

  return (
    <ol className="activity-steps" aria-label="Etapas do Faruvo" aria-live="polite">
      {events.map((event) => {
        const Icon = activityIcons[event.type] ?? Wrench;
        return (
          <li className={`activity-step ${event.status}`} key={event.id}>
            <span className="activity-step-icon" aria-hidden="true">
              {event.status === "running" ? (
                <LoaderCircle className="spin" size={15} />
              ) : event.status === "failed" ? (
                <CircleAlert size={15} />
              ) : (
                <Check size={15} />
              )}
            </span>
            <span className="activity-step-copy">
              <span className="activity-step-title">{event.message}</span>
              {event.detail && <span className="activity-step-detail">{event.detail}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
