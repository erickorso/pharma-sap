import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { createIdempotencyKey } from "../lib/idempotency";
import { queryKeys } from "../lib/queryKeys";

export function useIdempotency() {
  const queryClient = useQueryClient();
  const [key, setKey] = useState(() => {
    const initial = createIdempotencyKey("web");
    queryClient.setQueryData(queryKeys.idempotency, initial);
    return initial;
  });

  const reset = useCallback(
    (prefix = "web") => {
      const next = createIdempotencyKey(prefix);
      queryClient.setQueryData(queryKeys.idempotency, next);
      setKey(next);
    },
    [queryClient],
  );

  return { key, reset };
}
