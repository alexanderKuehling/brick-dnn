import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type LabelJob } from '@/api';

const POLL_MS = 2000;

/**
 * The newest suggestion job of a label set (`initial`: one that runs when the page opens),
 * followed while it is queued or running; `onDone` runs once when it ends.
 */
export function useLabelJob(initial: LabelJob | null, onDone: (job: LabelJob) => void) {
  const [job, setJob] = useState<LabelJob | null>(initial);
  const done = useRef(onDone);
  done.current = onDone;
  const active = job?.status === 'queued' || job?.status === 'running';

  useEffect(() => {
    if (!active || !job) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      api.labeling.jobs
        .get(job.id)
        .then((next) => {
          setJob(next);
          if (next.status === 'completed' || next.status === 'failed') {
            done.current(next);
          }
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => window.clearTimeout(timer);
  }, [active, job]);

  const follow = useCallback((started: LabelJob) => setJob(started), []);
  return { job, active, follow, dismiss: () => setJob(null) };
}
