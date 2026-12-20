/**
 * Device-local storage for field work (localStorage, survives reloads and offline restarts).
 *  - queue: signed inspections waiting to sync, each with its own device-generated submissionId
 *  - field pack: approved guidance + inspection list downloaded before going offline (BR07)
 */
import { useEffect, useState } from 'react';
import { storage } from '../../context/SessionContext';
import { uuid } from '../../lib/format';

const queueKey = (personId) => `nexus.queue.${personId}`;
const packKey = (personId, projectId) => `nexus.pack.${personId}.${projectId}`;
const EVENT = 'nexus:queue-changed';

export function newSubmissionId() {
  return `SUB-${uuid()}`;
}

export function loadQueue(personId) {
  return personId ? storage.read(queueKey(personId), []) : [];
}

export function saveQueue(personId, queue) {
  storage.write(queueKey(personId), queue);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { personId } }));
}

export function loadPack(personId, projectId) {
  return storage.read(packKey(personId, projectId), null);
}

export function savePack(personId, projectId, pack) {
  storage.write(packKey(personId, projectId), pack);
}

/** Number of captures on this device still waiting to reach the server. */
export function useQueuedCount(personId) {
  const count = () => loadQueue(personId).filter((i) => i.state === 'QUEUED' || i.state === 'SENDING').length;
  const [n, setN] = useState(count);
  useEffect(() => {
    const update = () => setN(count());
    update();
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId]);
  return n;
}
