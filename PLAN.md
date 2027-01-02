# Own — Plan (v4, 27 Dec 2026)

Pehle iska naam ASSA tha. Folder aur browser me save hone wali cheezon ke andar purana naam jaan-boojh kar rakha hai.

## Ek line me
Likho kaisa gaya. App use khud **kya accha gaya / kya galat gaya / kya sudharna hai** me jama deta hai. Ek tay din par poore group ki reports saath khulti hain.

Idea: jab koi aapki poori report dekhta hai, aap khud se jhooth nahi bol paate. (*The Obstacle Is the Way* se shuru hua.)

## Kaise chalta hai
1. **Likho:** jab mann ho, jaise mann ho. Koi form nahi.
2. **Apne aap sort:** teen hisse. Galat jagah gaya to ek tap me badlo.
3. **Share day:** jo reports bheji gayi hain, group ki tay date par saath khulti hain. Tab tak likhte reh sakte ho ya wapas le sakte ho.
4. **Hausla:** dost sirf react karte hain (Strong work, Proud of you, Keep pushing, Been there). **Chat nahi.**
5. **Vaada:** ek badlav jiska jawab agli report me dena hai (Yes / Partly / No).
6. **Ambition:** ek line jo mahino rehti hai. Vaade usi ki taraf kadam hain, aur bhejte waqt app poochta hai "Did this bring you closer?"

## Schedule
- Group apna gap chunta hai: har hafte, 10 din, 15 din ya custom (1 se 90).
- Agli date kabhi bhi badal sakti hai.
- Group banane wala tay karta hai: sirf wahi badle, ya group ka koi bhi.

## Log aur circles
- Har user ki apni **unique ID** (jaise `@naam`), jo badal sakte ho par do logon ki same nahi.
- **Kai circles:** har circle ka apna naam, log, share day aur gap.
- **Jodna:** registered user ko ID ya naam se dhoondo, ya invite link bhejo. Saamne wala haan kare tabhi judta hai.
- **Search me sirf** naam, ID aur photo dikhe. Email kabhi nahi.
- **Roles, WhatsApp jaisa:** banane wala admin; admin log jode, hataye, aur kisi aur ko admin banaye. Koi bhi khud nikal sakta hai; aakhri admin jaye to sabse purana member admin.
- **Hatne ya nikalne ke baad:** wo kuch nahi dekh sakta, aur uski reports bhi us circle se chali jaati hain. Naya member purani reports nahi dekhta.
- **Har baar chunna:** report ek hi likhi jaati hai; bhejte waqt circles chuno (pehle se kuch tick nahi hota). Har chuna hua circle use apni date par kholta hai. Baaki circles ko pata bhi nahi chalta.
- Reactions bhi har circle ke alag: ek circle doosre ko nahi dekh sakta.

## Screens
- **Entrance:** ek uljhi line sulajh kar circle banti hai, aur usi se 3D arena khulta hai (kareeb 3.5 second, visit me ek baar).
- **Home:** likhne ki jagah, vaada, ab tak ki report, share day.
- **To do:** jo bola wo karo, tick karte hi report me.
- **Reports:** jo report abhi likhi ja rahi hai aur saari purani, report by report chart (2 reports ke baad), message ki tarah copy.
- **Agents:** sabse upar ambition. Neeche uljhe dhaage chaar agents se guzar kar seedhe hote hain aur ek gole me band hote hain, jisme likha hai kitne kaam bache. Har agent par dabao to uska kaam dikhta hai.
- **Circle:** sab ki reports aur reactions.

## Design
- 3D sirf entrance par. Andar shaant tool, game nahi.
- Home ka orb report ke rang leta hai: accha neela/mint, galat rose, sudhar amber. Neeche likha hai kaunsa rang kya hai.
- Andar black, bahut baareek silver glitter, safed sheets. Har page ka ek kaam. Blue-purple gradient nahi.
- Font Host Grotesk. Ink `#0e0f12`, mint, rose, amber.
- Animation minimal: kam cheezein, ek saaf idea.

## Abhi kya asli nahi hai
- Supabase ka apna email sirf project ki team ko mail bhejta hai (2 per ghanta), isliye doston ke liye Google sign-in ya apna email service chahiye.

## Aage
1. ✅ Design, dashboard, schedule, entrance
2. ✅ Kai circles, unique ID, search, invite, members ki screens. ✅ Database aur privacy rules (`supabase/migrations/0001_circles.sql`), test ke saath.
   ✅ Login (email + password; Google ka button tab dikhta hai jab Supabase me on ho), har badlaav database me save, invite link (7 din). Bina login ke example log dikhte hain.
   **Baaki:** Google sign-in on karna, aur app ko internet par daalna (abhi sirf is computer par khulta hai, isliye invite link doosron ke liye nahi khulega).
   ✅ **Profile page:** naam, ID, email, password, sign out.
   ✅ **To do page:** pehle bolo, phir karo. Tick karte hi wo report ke "Went well" me "Said it, did it" ke saath jud jata hai, aur circle ko bhi dikhta hai.
   ✅ **AI (Groq):** notes ki sorting aur "What stands out". `api/ai.ts` server par chalta hai, key browser me nahi jaati. Sab signed-in users ke liye hamesha on; sirf unke apne notes jaate hain. Ek model fail ho to doosra, dono fail to purane word-rules. Free limit poore app ke liye ek hi hai (har model 100 request/din), per user nahi.
   ✅ **Chaar agents** (Python me LangGraph: `agents/graph.py`, unke nirdesh `agents/prompts.py` me): **Analyser** reports me sach dhoondta hai (pattern tabhi jab 2 reports me ho), **Researcher** seekhne wali cheez ka asli page dhoondhta hai (web par sirf topic jaata hai, jaise "LangGraph"), **Recommender** teen kadam deta hai, **Reviewer** (doosra model, Qwen) kamzor ya ulte sujhav hata deta hai aur wajah likhta hai. Sab hat jayein to Recommender ek baar phir koshish karta hai; wo bhi fail ho to pehle wali baatein bachi rehti hain. Din me ek baar khud, ya "Look again". Free limit thodi der ke liye bhare to agent 20 second tak rukta hai, phir doosra model. Search ke pages 7 din yaad rehte hain (`.own-cache/`), kyunki ek search me kareeb 17,700 tokens lagte hain. Health, paisa, rishte jaise topics ek word list bhi rokti hai.
   ✅ **Vaada (promise):** har report me ek. "Send" dabate hi pehle pichhle vaade ka jawab (Yes / Partly / No aur kyun), phir naya vaada, phir rukawat ka plan (If / Then). Circle ko vaada aur jawab dikhte hain; rukawat aur plan database hi kisi aur ko nahi deta. Circle ke padhne ke baad vaade ke shabd nahi badalte. AI teen plan sujhata hai aur batata hai ki wahi rukawat pehle kis report me thi.
   ✅ **Ambition:** Agents page par sabse upar. Shuru me sirf apni; circles ko dikhana apni marzi. "Closer?" ka jawab hamesha private.
   ✅ **Pehla vaada aaj se** shuru hota hai aur usi report me jawab maangta hai. Uske baad wale agli report se.
   Migrations 0001 se 0006 asli Supabase me chal chuki hain.
   Test: `npm test`. `tests/local-server.ts` isi computer par Supabase ki jagah leta hai, asli project ko nahi chhuta.
   ✅ **Tidy up:** ek hi baat ke kai notes ko AI ek line me jodne ka sujhav deta hai. Har ek par khud chunna hota hai. Numbers kabhi jode nahi jaate, asli notes bache rehte hain, aur agents unhi ko padhte hain.
3. App ko internet par daalna aur Google sign-in, phir asli dost ke saath 2-3 reports.
4. **Badlav ka saboot:** "late sona pehle 5 me se 4 reports me tha, ab 1 me". Iske liye kuch reports ka data chahiye.
5. **Remote MCP** (Supabase OAuth): har dost apne Claude se jude. Claude vaade ke baare me bhi pooch sake.
6. Reminder: share day se ek din pehle. Beech me saathi ka ek tap: "Ho raha hai?"
Nahi jodna: points, leaderboard, lambi streaks, chat.

## Data
`profiles`, `circles`, `circle_members`, `invites`, `invite_links`, `reports`, `report_circles` (kaun sa circle, kis din), `notes`, `todos`, `reactions`, `promises`, `promise_plans` (sirf apna), `promise_answers`, `ambitions`, `ambition_checks` (sirf apna)

## MCP tools
`add_notes`, `move_note`, `get_my_report`, `send_report` (circles chun kar), `add_todo`, `tick_todo`, `make_promise`, `answer_promise`, `list_circles`, `get_circle_reports` (sirf khuli hui), `react`, `set_schedule` (permission ho to).
Dost ka likha text Claude ke liye data hai, instruction nahi.
