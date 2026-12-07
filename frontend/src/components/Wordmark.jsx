export default function Wordmark({ size = 17.5, href }) {
  const content = (
    <>
      <span>Quely</span>
      <span
        style={{
          display: 'inline-block',
          width: `${size * 0.2}px`,
          height: `${size * 0.2}px`,
          backgroundColor: '#F36C21',
          marginLeft: '1px',
        }}
      />
    </>
  );
  const style = {
    fontSize: `${size}px`,
    fontWeight: 400,
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", Inter, sans-serif',
    letterSpacing: '-0.01em',
  };
  const cls = 'text-[#1D1D1F] inline-flex items-baseline';
  return href ? (
    <a href={href} className={`${cls} hover:opacity-85 transition-opacity`} style={style}>{content}</a>
  ) : (
    <span className={cls} style={style}>{content}</span>
  );
}
