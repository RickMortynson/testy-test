"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type EventItem = {
  id: string;
  message: string;
  status: string;
  created_at: string;
};

type ConnectionMode = "connecting" | "websocket" | "polling" | "offline";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:3001/events/ws";

const MAX_WS_RETRIES = 3;
const POLLING_INTERVAL_MS = 4000;

function mergeById(current: EventItem[], incoming: EventItem[]): EventItem[] {
  const byId = new Map<string, EventItem>();

  for (const event of [...incoming, ...current]) {
    const existing = byId.get(event.id);

    if (!existing) {
      byId.set(event.id, event);
      continue;
    }

    const keep =
      new Date(event.created_at).getTime() >=
      new Date(existing.created_at).getTime()
        ? event
        : existing;

    byId.set(event.id, keep);
  }

  return Array.from(byId.values()).sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
}

export default function Home() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [mode, setMode] = useState<ConnectionMode>("connecting");
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wsRetriesRef = useRef(0);
  const bcRef = useRef<BroadcastChannel | null>(null);

  const latestCreatedAt = useMemo(
    () => events[0]?.created_at ?? new Date(0).toISOString(),
    [events],
  );

  const mergeEvents = useCallback((incoming: EventItem[]) => {
    setEvents((current) => mergeById(current, incoming));
  }, []);

  const fetchEvents = useCallback(
    async (since?: string) => {
      const query = since ? `?since=${encodeURIComponent(since)}` : "";
      const response = await fetch(`${API_BASE}/events${query}`, {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`Failed to load events (${response.status})`);
      }

      const data = (await response.json()) as EventItem[];
      mergeEvents(data);
      return data;
    },
    [mergeEvents],
  );

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    setMode("polling");

    pollRef.current = setInterval(() => {
      void fetchEvents(latestCreatedAt).catch((pollError: unknown) => {
        const err = pollError as Error;
        setError(`Polling error: ${err.message}`);
        setMode("offline");
      });
    }, POLLING_INTERVAL_MS);
  }, [fetchEvents, latestCreatedAt, stopPolling]);

  const startWebSocket = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      wsRetriesRef.current = 0;
      stopPolling();
      setMode("websocket");
      setError(null);
    };

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data as string) as {
          type?: string;
          data?: EventItem;
        };

        if (payload.type === "event.created" && payload.data) {
          mergeEvents([payload.data]);
          bcRef.current?.postMessage(payload.data);
        }
      } catch (messageError) {
        const err = messageError as Error;
        setError(`WS message parse error: ${err.message}`);
      }
    };

    ws.onerror = () => {
      setError("WebSocket transport failed; switching to polling fallback.");
      ws.close();
    };

    ws.onclose = () => {
      wsRef.current = null;
      wsRetriesRef.current += 1;

      if (wsRetriesRef.current <= MAX_WS_RETRIES) {
        setMode("connecting");
        setTimeout(() => {
          startWebSocket();
        }, 800 * wsRetriesRef.current);
        return;
      }

      startPolling();
    };
  }, [mergeEvents, startPolling, stopPolling]);

  const refreshEvents = useCallback(async () => {
    try {
      setError(null);
      await fetchEvents();
    } catch (refreshError) {
      const err = refreshError as Error;
      setError(err.message);
    }
  }, [fetchEvents]);

  const createEvent = useCallback(async () => {
    setPosting(true);

    try {
      setError(null);
      const response = await fetch(`${API_BASE}/events`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });

      if (!response.ok) {
        throw new Error(`Failed to create event (${response.status})`);
      }

      const created = (await response.json()) as EventItem;
      mergeEvents([created]);
      bcRef.current?.postMessage(created);
    } catch (createError) {
      const err = createError as Error;
      setError(err.message);
    } finally {
      setPosting(false);
    }
  }, [mergeEvents]);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      try {
        setLoading(true);
        setError(null);
        await fetchEvents();

        if (!cancelled) {
          startWebSocket();
        }
      } catch (initError) {
        const err = initError as Error;
        setError(err.message);
        startPolling();
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      bcRef.current = new BroadcastChannel("events-feed");
      bcRef.current.onmessage = (messageEvent: MessageEvent<EventItem>) => {
        if (messageEvent.data?.id) {
          mergeEvents([messageEvent.data]);
        }
      };
    }

    void init();

    return () => {
      cancelled = true;
      wsRef.current?.close();
      wsRef.current = null;
      stopPolling();
      bcRef.current?.close();
      bcRef.current = null;
    };
  }, [fetchEvents, mergeEvents, startPolling, startWebSocket, stopPolling]);

  return (
    <main className="dashboard">
      <div className="toolbar">
        <h1>Event Dashboard</h1>
        <div className="actions">
          <button
            type="button"
            onClick={createEvent}
            disabled={posting || loading}
          >
            {posting ? "Creating..." : "Create Event"}
          </button>
          <button
            type="button"
            onClick={() => void refreshEvents()}
            disabled={loading}
          >
            Refresh Events
          </button>
        </div>
      </div>

      <p className="status">
        Status: <strong>{mode}</strong>
      </p>

      {error ? <p className="error">{error}</p> : null}

      {loading ? <p>Loading events...</p> : null}

      <ul className="events">
        {events.map((event) => (
          <li key={event.id}>
            <p>{event.message}</p>
            <small>
              id: {event.id} | status: {event.status} | {event.created_at}
            </small>
          </li>
        ))}
      </ul>
    </main>
  );
}
