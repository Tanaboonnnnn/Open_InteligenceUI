# Accessible React components

`createDefaultComponentRegistry(React)` returns semantic host-owned React primitives: Box, Row, Grid, Card, Title, Text, Label, Button, Divider, Badge, Code, Quote, List, ListItem, Table, TableRow, TableCell, and Chart. `getDefaultComponentSchemas()` provides the matching compiler allowlists.

These are intentionally small primitives rather than rigid answer templates. The host may style them with the included class names or replace them with its own trusted components. The Chart primitive is a compact SVG sparkline, not a full charting system.
