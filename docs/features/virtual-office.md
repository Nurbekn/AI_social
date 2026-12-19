# Virtual Office

The Virtual Office shows agents at their desks while working, in the break room when idle, and in the meeting room while attending a CEO meeting. Inactive agents are dimmed; selecting an agent opens the database-backed profile. Desk count follows the active backend agent roster. Monitor activity and character movement are local SVG/CSS effects and do not call AI or paid image services.

The Agents page groups Virtual Office, employees, meetings and settings into tabs. Virtual Office and the Meeting Room stay mounted while switching tabs so meeting attendance is preserved. The office's meeting action opens the Majlislar tab directly. Atlas is included in the employee roster.

Desk activity follows live inference in the current backend process. Historical run records remain available for inspection. A stale database run cannot animate a character at a desk.


### Live activity

The office roster uses the same backend activity snapshot as the map. Inference animations follow the active request count. The roster distinguishes a reported active model from the latest recorded model, and Agent Profile loads individual output and errors only when their run is expanded.
