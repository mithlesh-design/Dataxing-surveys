import { useCallback, useEffect, useRef, useState } from 'react';
import { surveyApi } from '../api/surveyApi';
import { useApp } from '../context/AppContext';
import { EMPTY_FILTERS } from '../components/surveys/SurveyFilters';
import { downloadCsv } from '../utils/csv';
import { toYmd } from '../utils/format';

// Shared list state for the Schedule Survey and Surveys pages: draft vs applied filters,
// pagination, header-country scoping, row expansion, reload and CSV export.
export default function useSurveyList({ exportColumns, exportName }) {
  const { headerCountry, toast } = useApp();
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ loading: true, error: '', items: [], total: 0, statusCounts: {}, loaded: false });
  const [expanded, setExpanded] = useState(() => new Set());
  const [exporting, setExporting] = useState(false);
  const firstCountry = useRef(true);

  useEffect(() => {
    if (firstCountry.current) {
      firstCountry.current = false;
      return;
    }
    setPage(1);
  }, [headerCountry]);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: '' }));
    surveyApi
      .list({ filters: applied, page, pageSize, headerCountry })
      .then((res) => {
        if (cancelled) return;
        const totalPages = Math.max(1, Math.ceil(res.total / pageSize));
        if (page > totalPages) {
          setPage(totalPages);
          return;
        }
        setState({ loading: false, error: '', items: res.items, total: res.total, statusCounts: res.statusCounts, loaded: true });
      })
      .catch((err) => {
        if (!cancelled) setState((s) => ({ ...s, loading: false, error: err.message }));
      });
    return () => {
      cancelled = true;
    };
  }, [applied, page, pageSize, headerCountry, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const apply = () => {
    setApplied({ ...draft });
    setPage(1);
    reload();
  };

  const clear = () => {
    setDraft((d) => ({ ...EMPTY_FILTERS, status: d.status }));
    setApplied((a) => ({ ...EMPTY_FILTERS, status: a.status }));
    setPage(1);
    reload();
  };

  // Lifecycle tabs apply immediately (no "Filter" click needed).
  const setStatusTab = (status) => {
    setDraft((d) => ({ ...d, status }));
    setApplied((a) => ({ ...a, status }));
    setPage(1);
  };

  const changePageSize = (size) => {
    setPageSize(size);
    setPage(1);
  };

  const toggleExpanded = (id) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const rows = await surveyApi.exportAll({ filters: applied, headerCountry });
      if (!rows.length) {
        toast('warning', 'There is no data to export for the current filters.');
        return;
      }
      const flat = rows.flatMap((s) => [{ ...s, isChild: false }, ...s.children.map((c) => ({ ...c, parent: s, isChild: true }))]);
      downloadCsv(`${exportName}-${toYmd(new Date())}.csv`, exportColumns, flat);
      toast('success', `Exported ${rows.length} survey${rows.length === 1 ? '' : 's'} (${flat.length} rows).`);
    } catch (err) {
      toast('error', `Export failed: ${err.message}`);
    } finally {
      setExporting(false);
    }
  };

  return {
    draft,
    setDraft,
    applied,
    apply,
    clear,
    setStatusTab,
    page,
    setPage,
    pageSize,
    changePageSize,
    ...state,
    reload,
    expanded,
    toggleExpanded,
    exporting,
    exportCsv,
  };
}
