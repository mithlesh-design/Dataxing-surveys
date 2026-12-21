import { EmptyState, ErrorState, Spinner } from '../ui/States';
import Pagination, { ViewSize, rangeLabel } from '../ui/Pagination';

// Card wrapper shared by both survey tables: view-size picker, range label, overlays and states.
// `numbered` adds page number buttons to the pagination.
export default function SurveyTableCard({ list, children, toolbar = null, numbered = false }) {
  const { loading, loaded, error, total, page, pageSize, setPage, changePageSize, reload } = list;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  let content;
  if (!loaded && loading) content = <Spinner className="py-5" label="Loading surveys" />;
  else if (!loaded && error) content = <ErrorState message={error} onRetry={reload} />;
  else if (total === 0 && !loading)
    content = (
      <>
        {error ? <ErrorState message={error} onRetry={reload} /> : null}
        <EmptyState />
      </>
    );
  else
    content = (
      <>
        {error ? (
          <div className="mb-3">
            <ErrorState message={error} onRetry={reload} />
          </div>
        ) : null}
        <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap dx-table-toolbar">
          <div className="d-flex align-items-center flex-wrap">
            <ViewSize value={pageSize} onChange={changePageSize} />
            {toolbar}
          </div>
          <span className="dx-range">{rangeLabel(page, pageSize, total)}</span>
        </div>
        <div className="position-relative">
          {loading ? (
            <div className="dx-table-overlay">
              <Spinner />
            </div>
          ) : null}
          <div className="table-responsive dx-table-scroll">{children}</div>
        </div>
        <Pagination page={page} totalPages={totalPages} onChange={setPage} disabled={loading} numbered={numbered} />
      </>
    );

  return <div className="jumbotron bg-white p-3 border shadow-sm dx-table-card">{content}</div>;
}
