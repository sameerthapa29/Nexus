import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, setActor, setOfflineMode } from '../api/client';

const SessionContext = createContext(null);

const read = (key, fallback = null) => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable */
  }
};

export function SessionProvider({ children }) {
  const [persons, setPersons] = useState(() => read('nexus.persons', []));
  const accessRequest = useRef(0);
  const [directoryLoaded, setDirectoryLoaded] = useState(false);
  const [personsError, setPersonsError] = useState(null);
  const [personId, setPersonIdState] = useState(() => {
    const id = read('nexus.personId', '');
    setActor(id);
    return id;
  });
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectIdState] = useState('');
  const [access, setAccess] = useState(null);
  const [accessError, setAccessError] = useState(null);
  const [accessLoading, setAccessLoading] = useState(false);
  const [organisations, setOrganisations] = useState(() => read('nexus.organisations', []));
  const [offlineMode, setOfflineState] = useState(() => {
    const v = read('nexus.offline', false);
    setOfflineMode(v);
    return v;
  });
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  const [refreshKey, setRefreshKey] = useState(0);

  const offline = offlineMode || !browserOnline;

  useEffect(() => {
    const on = () => setBrowserOnline(true);
    const off = () => setBrowserOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const toggleOffline = useCallback((value) => {
    setOfflineMode(value);
    write('nexus.offline', value);
    setOfflineState(value);
  }, []);

  const loadDirectory = useCallback(async () => {
    if (offline) return;
    try {
      const [p, o] = await Promise.all([api.persons(), api.organisations()]);
      setDirectoryLoaded(true);
      setPersons(p.persons);
      setOrganisations(o.organisations);
      write('nexus.persons', p.persons);
      write('nexus.organisations', o.organisations);
      setPersonsError(null);
    } catch (err) {
      setPersonsError(err);
    }
  }, [offline]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory, refreshKey]);

  const setPersonId = useCallback((id) => {
    accessRequest.current++;
    setProjects([]);
    setProjectIdState('');
    setAccessError(null);
    setActor(id);
    write('nexus.personId', id);
    setPersonIdState(id);
    setAccess(null);
  }, []);

  const setProjectId = useCallback(
    (id) => {
      accessRequest.current++;
      setAccess(null);
      setAccessError(null);
      setProjectIdState(id);
      if (personId) write(`nexus.project.${personId}`, id);
    },
    [personId]
  );

  useEffect(() => {
    if (!personId) {
      setProjects([]);
      setProjectIdState('');
      return;
    }
    const cacheKey = `nexus.projects.${personId}`;
    const choose = (list) => {
      const saved = read(`nexus.project.${personId}`, '');
      const pick =
        (saved && list.find((p) => p.projectId === saved)) || list.find((p) => p.accessStatus === 'PERMITTED') || list[0];
      setProjectIdState(pick ? pick.projectId : '');
    };
    if (offline) {
      const cached = read(cacheKey, []);
      setProjects(cached);
      choose(cached);
      return;
    }
    let active = true;
    api
      .myProjects()
      .then((d) => {
        if (!active) return;
        setProjects(d.projects);
        write(cacheKey, d.projects);
        choose(d.projects);
      })
      .catch(() => {
        if (!active) return;
        const cached = read(cacheKey, []);
        setProjects(cached);
        choose(cached);
      });
    return () => {
      active = false;
    };
  }, [personId, offline, refreshKey]);

  const recheckAccess = useCallback(async () => {
    const request = ++accessRequest.current;
    setAccessLoading(false);
    if (!personId || !projectId) {
      setAccess(null);
      return;
    }
    if (offline) {
      setAccess(read(`nexus.access.${personId}.${projectId}`, null));
      setAccessError(null);
      return;
    }
    setAccessLoading(true);
    try {
      const result = await api.checkAccess(projectId);
      if (request !== accessRequest.current) return;
      setAccess(result);
      write(`nexus.access.${personId}.${projectId}`, result);
      setAccessError(null);
    } catch (err) {
      if (request !== accessRequest.current) return;
      setAccessError(err);
      setAccess(null);
    } finally {
      if (request === accessRequest.current) setAccessLoading(false);
    }
  }, [personId, projectId, offline]);

  useEffect(() => {
    recheckAccess();
  }, [recheckAccess, refreshKey]);

  const person = useMemo(() => persons.find((p) => p.personId === personId) || null, [persons, personId]);
  const project = useMemo(() => projects.find((p) => p.projectId === projectId) || null, [projects, projectId]);
  const personName = useCallback((id) => persons.find((p) => p.personId === id)?.name || id, [persons]);
  const orgName = useCallback((id) => organisations.find((o) => o.organisationId === id)?.name || id, [organisations]);

  const value = {
    persons,
    directoryLoaded,
    personsError,
    person,
    personId,
    setPersonId,
    projects,
    project,
    projectId,
    setProjectId,
    access,
    accessError,
    accessLoading,
    permitted: access?.accessStatus === 'PERMITTED',
    recheckAccess,
    organisations,
    offline,
    offlineMode,
    browserOnline,
    toggleOffline,
    refresh: () => setRefreshKey((k) => k + 1),
    refreshKey,
    personName,
    orgName,
    role: person?.role || null,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}

export const storage = { read, write };
