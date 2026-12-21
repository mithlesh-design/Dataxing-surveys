import { useCallback, useEffect, useState } from 'react';
import { biddingApi } from '../../bidding/api/biddingApi';
import { useApp } from '../../context/AppContext';
import { EMPTY_ORDER_FILTERS } from '../components/OrderFilters';
import { downloadCsv } from '../../utils/csv';
import { toYmd } from '../../utils/format';

// Orders list state (mirrors useBidList): draft vs applied filters, quick-filter stage, pagination,
// reload, CSV export and the responsiveness summary. The returned object also fits SurveyTableCard.
export default function useOrderList({ exportColumns }) {
  const { toast } = useApp();
  const [draft, setDraft] = useState(EMPTY_ORDER_FILTERS);
  const [applied, setApplied] = useState(EMPTY_ORDER_FILTERS);
  const [stage, setStageValue] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ loading: true, error: '', items: [], total: 0, stageCounts: {}, stats: null, loaded: false });
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: '' }));
    biddingApi
      .listOrderPage({ filters: applied, stage, page, pageSize })
      .then((res) => {
        if (cancelled) return;
        const totalPages = Math.max(1, Math.ceil(res.total / pageSize));
        if (page > totalPages) {
          setPage(totalPages);
          return;
        }
        setState({ loading: false, error: '', items: res.items, total: res.total, stageCounts: res.stageCounts, stats: res.stats, loaded: true });
      })
      .catch((err) => {
        if (!cancelled) setState((s) => ({ ...s, loading: false, error: err.message }));
      });
    return () => {
      cancelled = true;
    };
  }, [applied, stage, page, pageSize, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const apply = (values) => {
    setDraft(values);
    setApplied({ ...values });
    setPage(1);
    reload();
  };

  const clear = () => {
    setDraft(EMPTY_ORDER_FILTERS);
    setApplied(EMPTY_ORDER_FILTERS);
    setPage(1);
    reload();
  };

  // Quick-filter pills apply immediately.
  const setStage = (value) => {
    setStageValue(value);
    setPage(1);
  };

  const changePageSize = (size) => {
    setPageSize(size);
    setPage(1);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const rows = await biddingApi.exportOrders({ filters: applied, stage });
      if (!rows.length) {
        toast('warning', 'There is no data to export for the current filters.');
        return;
      }
      downloadCsv(`orders-${toYmd(new Date())}.csv`, exportColumns, rows);
      toast('success', `Exported ${rows.length} order${rows.length === 1 ? '' : 's'}.`);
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
    stage,
    setStage,
    page,
    setPage,
    pageSize,
    changePageSize,
    ...state,
    reload,
    exporting,
    exportCsv,
  };
}
