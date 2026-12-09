import { useCallback, useEffect, useState } from "react";
import { request } from "./api.js";

export function useResource(path) {
  const [state, setState] = useState({ status: "loading", data: null, error: null });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!path) return undefined;
    const controller = new AbortController();
    setState((previous) => ({ ...previous, status: "loading", error: null }));
    request(path, { signal: controller.signal })
      .then((payload) => setState({ status: "ready", data: payload, error: null }))
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", data: null, error });
      });
    return () => controller.abort();
  }, [path, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return { ...state, reload };
}
