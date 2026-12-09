import { useEffect, useState } from "react";
import api from "./api";

export default function useDemoPayments() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/payments/capabilities", { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setEnabled(data.demo_payments_enabled === true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setEnabled(false);
      });
    return () => controller.abort();
  }, []);

  return enabled;
}
