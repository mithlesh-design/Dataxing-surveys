export default function PageTitle({ title, action }) {
  return (
    <div className="dx-title-wrap">
      <div className="dx-title-card">
        <div className="d-flex align-items-center justify-content-between">
          <h4 className="dx-title">{title}</h4>
          {action}
        </div>
      </div>
    </div>
  );
}
