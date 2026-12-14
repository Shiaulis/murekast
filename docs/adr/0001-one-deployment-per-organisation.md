# One deployment per organisation

Murekast starts as a pilot for one organisation and may later be offered to others. Each organisation gets its own deployment, and the code has no concept of an organisation: its name, operator, topics and languages come from settings. This keeps the pilot simple and keeps each organisation's data fully separate; the cost is that each new customer is another deployment, and serving many from one deployment later would mean real rework.

## Considered Options

- **Several organisations in one deployment from day one.** Rejected for now: it adds tenant scoping to every query and screen before there is a second customer.
