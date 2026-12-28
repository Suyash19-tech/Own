# Own

**An honest look back, together.** Write down how your week really went. Own sorts it into what went well, what went wrong and what to improve, and on one set day your circle's reports open together.

![The entrance of Own](docs/screenshots/entrance.jpg)

Most apps ask what you did. Own asks whether the thing you said you would change has changed.

## Who it is for

- **Two or three friends** who want to hold each other to something, and keep forgetting to send that weekly update.
- **A study group** where everyone is learning something different.
- **A small team** that wants an honest retro without a meeting.
- **Just you.** It works without a circle: your report closes every seven days, and nobody else reads it.

## How a week looks

### 1. Say what it is all for

Your ambition sits at the top of **Progress** and stays there for months. Every promise is a step towards it. It is private unless you choose to show it to your circles.

![The dashboard, with the ambition, a place to write, the promise and the report orb](docs/screenshots/dashboard.jpg)

The orb is your report: mint for what went well, pink for what went wrong, amber for what to improve. The line around it shows how close the share day is.

### 2. Write it as it comes

One messy line is enough, good and bad together. It works in English, Hindi and Hinglish.

![Writing a messy note about the week](docs/screenshots/write.jpg)

### 3. It sorts itself, and three agents read it

Your words land in the right column, unchanged. On **Progress**, next to how your reports compare:

- the **Analyser** finds what is true in your reports, and only calls something a pattern if it is in at least two of them,
- the **Recommender** suggests small next steps, which go to your to-do list with one tap,
- the **Reviewer**, a different model, throws out the weak ones and says why.

![The sorted report, with the analyser, the recommender and the reviewer](docs/screenshots/agents.jpg)

### 4. Promise one thing, and plan for what gets in the way

Pick one thing from "To improve". Then write what really stops you, which part is in your hands, and what you will do when it happens. The plan is for your eyes only.

![Planning for what gets in the way of a promise](docs/screenshots/plan.jpg)

### 5. Say it, do it, tick it

What you tick off goes into the report by itself.

![The to-do page](docs/screenshots/todo.jpg)

### LeetCode counts itself

Add your LeetCode username on your profile. The questions you solve join your report, checked every night just after midnight in India and whenever you press **Sync**. No password is needed. It uses LeetCode's public but unofficial API, so it may stop working if LeetCode changes it.

### 6. Share it on the day

For each report you choose which circles may read it. On the share day, everybody's reports open together. Friends can react, but there is no chat.

![Three reports of a circle side by side](docs/screenshots/circle.jpg)

### 7. Answer for your promise

The next report starts with last time's promise. Yes, partly or no, and why. Then keep it, make it smaller, or let it go.

![Answering whether the promise was kept](docs/screenshots/answer.jpg)

*The people and notes in these pictures are made up.*

## Run it

You need Node 22.18 or newer, a free [Supabase](https://supabase.com) project and a free [Groq](https://console.groq.com/keys) key.

```bash
git clone https://github.com/Suyash19-tech/Own.git
cd Own
npm install
cp .env.example .env.local
```

1. In the Supabase **SQL Editor**, run the files in [`supabase/migrations`](supabase/migrations) once each, in order.
2. Under **Authentication → URL Configuration**, set the Site URL to `http://localhost:5173`.
3. Fill in `.env.local`.
4. Start it with `npm run dev` and open [localhost:5173](http://localhost:5173).

To look around without any of that, skip the setup and run `npm run dev`. Without keys it opens with made-up people, and sorts notes with simple word rules instead of AI.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app |
| `npm test` | Runs the tests, including the database rules, on a local Postgres. Your real project is not touched |
| `npm run build` | Checks the types and builds the app |
| `npm run lint` | Lints the code |

## How it is built

- **App:** React 19, TypeScript, Vite, Tailwind CSS, and three.js for the entrance.
- **Data:** Supabase. Row level security in Postgres decides who can read what, so a report cannot be read before its share day or by a circle it was not sent to.
- **AI:** open models on Groq, called only from [`api/ai.ts`](api/ai.ts), so the key never reaches the browser. If one model fails, another takes over, and if none answers, word rules still sort the notes.
- **The agents:** a small graph in [`src/lib/agents.ts`](src/lib/agents.ts). If the reviewer refuses every suggestion, the recommender hears why and tries once more.

## Privacy

- A report is seen only by the circles you pick, and only from their share day.
- Your plan, what gets in your way, and whether a report brought you closer to your ambition are never shown to anyone else.
- Search shows a name, an ID and a colour, never an email address.
- For the AI, your own notes, promises, to-dos and ambition are sent to Groq. Your friends' reports are not.

## Where it stands

It runs on your own computer. It is not hosted yet, so invite links only open for people who can reach your machine. Next are hosting with Google sign-in, a remote MCP server so that Claude can add notes and ask about your promise, and reminders before the share day. The plan, in Hinglish, is in [`PLAN.md`](PLAN.md).
