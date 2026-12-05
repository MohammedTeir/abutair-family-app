import { useState } from 'react';
import type { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { toast } from '@/components/toast';

/**
 * Shared form submit: validates with the same Zod schema the server uses, shows errors under each field,
 * calls onInvalid(firstKey) so the screen can focus the first invalid field, and puts server errors under the submit button.
 */
export function useSubmit<S extends z.ZodType>(schema: S, opts: { path: string; method?: string; success: string; invalidate?: unknown[][]; onDone?: (res: any) => void; onInvalid?: (key: string) => void }) {
  const qc = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const submit = async (input: unknown) => {
    setFormError(undefined);
    const r = schema.safeParse(input);
    if (!r.success) {
      const e: Record<string, string> = {};
      r.error.issues.forEach((i) => { e[i.path.join('.') || '_'] ??= i.message; });
      setErrors(e); opts.onInvalid?.(Object.keys(e)[0]); return;
    }
    setErrors({}); setBusy(true);
    try {
      const res = await api(opts.path, { method: opts.method ?? 'POST', body: r.data });
      await Promise.all((opts.invalidate ?? [['admin']]).map((k) => qc.invalidateQueries({ queryKey: k })));
      toast(opts.success);
      if (opts.onDone) opts.onDone(res); else router.back();
    } catch (e) {
      const f = fieldErrors(e);
      if (Object.keys(f).length) { setErrors(f); opts.onInvalid?.(Object.keys(f)[0]); } else setFormError(errorMessage(e));
    } finally { setBusy(false); }
  };
  return { errors, formError, busy, submit, setErrors };
}
