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

Your ambition sits at the top of **Agents** and stays there for months. Every promise is a step towards it. It is private unless you choose to show it to your circles.

![The home page, with a place to write, the promise, the report so far and the report orb](docs/screenshots/dashboard.jpg)

The orb is your report: mint for what went well, pink for what went wrong, amber for what to improve. The line around it shows how close the share day is.

### 2. Write it as it comes

One messy line is enough, good and bad together. It works in English, Hindi and Hinglish.

![Writing a messy note about the week](docs/screenshots/write.jpg)

### 3. It sorts itself, and four agents read it

Your words land in the right column, unchanged. On **Agents** you can watch four of them work on it, one after the other, and open each one to see what it did:

- the **Analyser** finds what is true in your reports, and only calls something a pattern if it is in at least two of them,
- the **Researcher** looks up a tutorial or exercise when you are learning something, and only passes on links the search really returned,
- the **Recommender** suggests small next steps, which go to your to-do list with one tap,
- the **Reviewer**, a different model, checks that your reports really say what the Analyser claims, then throws out the weak steps and says why.

![The agents page: a tangle of threads is combed straight past four agents and ends in two things to do](docs/screenshots/agents.jpg)

When several notes are about the same thing, **Tidy up** offers to read them as one, before and after side by side. You choose for each. It never adds up numbers, your own notes are kept, and one tap brings them back.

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

### 7. Look back

**Reports** keeps every report, the one you are writing included, and shows how they compare.

![The reports page, with a chart of what went well and wrong in five reports](docs/screenshots/reports.jpg)

### 8. Answer for your promise

The next report starts with last time's promise. Yes, partly or no, and why. Then keep it, make it smaller, or let it go.

![Answering whether the promise was kept](docs/screenshots/answer.jpg)

*The people and notes in these pictures are made up.*

## Run it

You need Node 22.18 or newer, Python 3.11 or newer, a free [Supabase](https://supabase.com) project and a free [Groq](https://console.groq.com/keys) key.

```bash
git clone https://github.com/Suyash19-tech/Own.git
cd Own
npm install
npm run agents:setup
cp .env.example .env.local
```

1. In the Supabase **SQL Editor**, run the files in [`supabase/migrations`](supabase/migrations) once each, in order.
2. Under **Authentication → URL Configuration**, set the Site URL to `http://localhost:5173`.
3. Fill in `.env.local`.
4. Start it with `npm run dev` and open [localhost:5173](http://localhost:5173).

To look around without any of that, skip the setup and run `npm run dev`. Without keys it opens with made-up people, and sorts notes with simple word rules instead of AI.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app, and the Python agents with it |
| `npm run agents:setup` | Installs the Python agents into `.venv`. Once is enough |
| `npm run agents:test` | Tests the agents with made-up answers, without a key |
| `npm test` | Runs the tests, including the database rules, on a local Postgres. Your real project is not touched |
| `npm run build` | Checks the types and builds the app |
| `npm run lint` | Lints the code |

## How it is built

- **App:** React 19, TypeScript, Vite, Tailwind CSS, and three.js for the entrance.
- **Data:** Supabase. Row level security in Postgres decides who can read what, so a report cannot be read before its share day or by a circle it was not sent to.
- **AI:** open models on Groq, called only from the server ([`api/ai.ts`](api/ai.ts) and [`agents/llm.py`](agents/llm.py)), so the key never reaches the browser. If one model fails, another takes over, and if none answers, word rules still sort the notes.
- **The agents:** a [LangGraph](https://github.com/langchain-ai/langgraph) graph in Python, in [`agents/graph.py`](agents/graph.py), behind a small FastAPI server. They remember what they suggested, and see from your to-do list what you did with it ([`agents/memory.py`](agents/memory.py)). What each agent is told is in [`agents/prompts.py`](agents/prompts.py). The researcher uses Groq's web search ([`agents/research.py`](agents/research.py)). If the reviewer finds most of the main finding untrue, the analyser looks again, and if it refuses every suggestion, the recommender does, each once. When a free limit is reached for a moment, an agent waits up to 20 seconds before it passes its work to another model. `python -m agents.evals.reviewer` scores the reviewer on labelled examples.

## Privacy

- A report is seen only by the circles you pick, and only from their share day.
- After tidying up, your circles see the tidied line. The notes behind it stay visible only to you.
- What the agents suggested to you is kept in your Supabase project, and only you can read it.
- Your plan, what gets in your way, and whether a report brought you closer to your ambition are never shown to anyone else.
- Search shows a name, an ID and a colour, never an email address.
- For the AI, your own notes, promises, to-dos, ambition and earlier suggestions are sent to Groq. Your friends' reports are not.
- For the web search only the name of what you are learning is used, such as "LangGraph". Your notes, name and goals are not part of it. The agents are told not to search for health, money, feelings or relationships, and a word list blocks the common words for them, in English and Hinglish. A rare word can still slip past that list.

## Where it stands

It runs on your own computer. It is not hosted yet, so invite links only open for people who can reach your machine. Next are hosting with Google sign-in, a remote MCP server so that Claude can add notes and ask about your promise, and reminders before the share day. The plan, in Hinglish, is in [`PLAN.md`](PLAN.md).
