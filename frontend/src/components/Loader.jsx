export default function Loader({ size = 14 }) {
  return (
    <div className="sq-loader" role="status" aria-label="Loading" style={{ '--size': `${size}px` }}>
      <span />
      <span />
      <span />
    </div>
  );
}
