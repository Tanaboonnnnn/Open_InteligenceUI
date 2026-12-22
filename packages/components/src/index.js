/** Accessible host-owned primitives for the React renderer. React is injected. */
export function createDefaultComponentRegistry(React) {
  if (!React?.createElement) throw new TypeError('React implementation is required');
  const h = React.createElement;
  const Box = ({ children, className = '', ...props }) => h('div', { ...props, className: `oui-box ${className}`.trim() }, children);
  const Row = ({ children, className = '', ...props }) => h('div', { ...props, className: `oui-row ${className}`.trim() }, children);
  const Grid = ({ columns = 2, children, className = '', ...props }) => h('div', { ...props, className: `oui-grid ${className}`.trim(), style: { ...(props.style ?? {}), '--oui-columns': String(Math.max(1, Math.min(6, Number(columns) || 2))) } }, children);
  const Card = ({ title, children, className = '', ...props }) => h('section', { ...props, className: `oui-card ${className}`.trim() }, title ? h('h2', { className: 'oui-card-title' }, title) : null, children);
  const Title = ({ level = 2, children, ...props }) => h(`h${Math.max(1, Math.min(6, Number(level) || 2))}`, { ...props, className: `oui-title ${props.className ?? ''}`.trim() }, children);
  const Text = ({ as = 'p', children, ...props }) => h(['p', 'span', 'div', 'strong', 'em'].includes(as) ? as : 'p', { ...props, className: `oui-text ${props.className ?? ''}`.trim() }, children);
  const Label = ({ htmlFor, children, ...props }) => h('label', { ...props, htmlFor, className: `oui-label ${props.className ?? ''}`.trim() }, children);
  const Button = ({ variant = 'primary', type = 'button', children, ...props }) => h('button', { ...props, type, className: `oui-button oui-button-${variant} ${props.className ?? ''}`.trim() }, children);
  const Divider = props => h('hr', { ...props, className: `oui-divider ${props.className ?? ''}`.trim() });
  const Badge = ({ tone = 'neutral', children, ...props }) => h('span', { ...props, className: `oui-badge oui-badge-${['success', 'warning', 'danger', 'neutral'].includes(tone) ? tone : 'neutral'} ${props.className ?? ''}`.trim() }, children);
  const Code = ({ children, ...props }) => h('code', { ...props, className: `oui-code ${props.className ?? ''}`.trim() }, children);
  const Quote = ({ children, ...props }) => h('blockquote', { ...props, className: `oui-quote ${props.className ?? ''}`.trim() }, children);
  const List = ({ ordered = false, children, ...props }) => h(ordered ? 'ol' : 'ul', { ...props, className: `oui-list ${props.className ?? ''}`.trim() }, children);
  const ListItem = ({ children, ...props }) => h('li', props, children);
  const Table = ({ children, caption, ...props }) => h('table', { ...props, className: `oui-table ${props.className ?? ''}`.trim() }, caption ? h('caption', null, caption) : null, children);
  const TableRow = ({ children, header = false, ...props }) => h('tr', props, children);
  const TableCell = ({ children, header = false, ...props }) => h(header ? 'th' : 'td', header ? { scope: props.scope ?? 'col', ...props } : props, children);
  const Chart = ({ data = [], label = 'Chart', ...props }) => {
    const values = Array.isArray(data) ? data.filter(value => typeof value === 'number' && Number.isFinite(value)).slice(0, 200) : [];
    const min = Math.min(0, ...values); const max = Math.max(1, ...values); const range = max - min || 1;
    const points = values.map((value, index) => `${values.length < 2 ? 50 : index / (values.length - 1) * 100},${100 - ((value - min) / range) * 90}`).join(' ');
    return h('svg', { ...props, viewBox: '0 0 100 100', role: 'img', 'aria-label': label, className: `oui-chart ${props.className ?? ''}`.trim() }, h('polyline', { points, fill: 'none', stroke: 'currentColor', strokeWidth: 2, vectorEffect: 'non-scaling-stroke' }));
  };
  return { Box, Row, Grid, Card, Title, Text, Label, Button, Divider, Badge, Code, Quote, List, ListItem, Table, TableRow, TableCell, Chart };
}

export function getDefaultComponentSchemas() {
  return {
    Box: { props: {} }, Row: { props: {} }, Grid: { props: { columns: { type: 'number', min: 1, max: 6 } } },
    Card: { props: { title: { type: 'string', required: true }, key: { type: 'string' } } },
    Title: { props: { level: { type: 'number', min: 1, max: 6 } } }, Text: { props: { as: { type: 'string', enum: ['p', 'span', 'div', 'strong', 'em'] } } }, Label: { props: { htmlFor: { type: 'string' } } },
    Button: { props: { action: { type: 'string' }, variant: { type: 'string', enum: ['primary', 'secondary'] }, type: { type: 'string', enum: ['button', 'submit', 'reset'] }, disabled: { type: 'boolean' } } }, Divider: { props: {} },
    Badge: { props: { tone: { type: 'string', enum: ['success', 'warning', 'danger', 'neutral'] } } }, Code: { props: {} }, Quote: { props: {} },
    List: { props: { ordered: { type: 'boolean' } } }, ListItem: { props: {} },
    Table: { props: { caption: { type: 'string' } } }, TableRow: { props: { header: { type: 'boolean' } } },
    TableCell: { props: { header: { type: 'boolean' }, scope: { type: 'string', enum: ['row', 'col', 'rowgroup', 'colgroup'] }, colSpan: { type: 'number', min: 1 }, rowSpan: { type: 'number', min: 1 } } }, Chart: { props: { data: { type: 'any' }, label: { type: 'string' } } },
  };
}
