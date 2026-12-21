import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import Modal from '../components/ui/Modal';
import Icon from '../components/Icons';
import { USERS, userByName } from '../data/users';

const AppContext = createContext(null);

const readPref = (key, fallback) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
const writePref = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
};

const TOAST_ICON = { success: 'check', error: 'error', info: 'info', warning: 'error' };

export function AppProvider({ children }) {
  const [headerCountry, setHeaderCountryState] = useState(() => readPref('dx-header-country', ''));
  const [language, setLanguageState] = useState(() => readPref('dx-language', 'en'));
  const [userName, setUserName] = useState(() => readPref('dx-demo-user', USERS[0].name));
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const toastSeq = useRef(0);

  const setHeaderCountry = useCallback((value) => {
    setHeaderCountryState(value);
    writePref('dx-header-country', value);
  }, []);
  const setLanguage = useCallback((value) => {
    setLanguageState(value);
    writePref('dx-language', value);
  }, []);

  // There is no login yet: the profile menu switches between the demo users of data/users.js.
  const currentUser = userByName(userName) || USERS[0];
  const switchUser = useCallback((name) => {
    setUserName(name);
    writePref('dx-demo-user', name);
  }, []);

  const dismissToast = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const toast = useCallback(
    (type, message, { timeout = 4000 } = {}) => {
      toastSeq.current += 1;
      const id = toastSeq.current;
      setToasts((list) => [...list.slice(-3), { id, type, message }]);
      if (timeout) setTimeout(() => dismissToast(id), timeout);
    },
    [dismissToast],
  );

  // Promise-based confirmation dialog: `if (await confirm({...})) doIt()`.
  const confirm = useCallback(
    (options) =>
      new Promise((resolve) => {
        setConfirmState({
          title: 'Are you sure?',
          confirmText: 'Confirm',
          cancelText: 'Cancel',
          variant: 'primary',
          ...options,
          resolve,
        });
      }),
    [],
  );

  const closeConfirm = (result) => {
    confirmState?.resolve(result);
    setConfirmState(null);
  };

  const value = useMemo(
    () => ({ headerCountry, setHeaderCountry, language, setLanguage, toast, confirm, currentUser, switchUser }),
    [headerCountry, setHeaderCountry, language, setLanguage, toast, confirm, currentUser, switchUser],
  );

  return (
    <AppContext.Provider value={value}>
      {children}

      <div className="dx-toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`dx-toast dx-toast-${t.type}`}>
            <Icon name={TOAST_ICON[t.type] || 'info'} size={20} />
            <div className="dx-toast-msg">{t.message}</div>
            <button type="button" className="close" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
              <span aria-hidden="true">&times;</span>
            </button>
          </div>
        ))}
      </div>

      <Modal
        show={!!confirmState}
        onClose={() => closeConfirm(false)}
        title={confirmState?.title}
        dialogClassName="dx-confirm"
        footer={
          <div className="d-flex w-100 justify-content-end">
            <button type="button" className="btn btn-light mr-2" onClick={() => closeConfirm(false)}>
              {confirmState?.cancelText}
            </button>
            <button
              type="button"
              className={`btn btn-${confirmState?.variant}`}
              onClick={() => closeConfirm(true)}
              autoFocus
            >
              {confirmState?.confirmText}
            </button>
          </div>
        }
      >
        <div className="dx-confirm-body">{confirmState?.message}</div>
      </Modal>
    </AppContext.Provider>
  );
}

export const useApp = () => useContext(AppContext);
