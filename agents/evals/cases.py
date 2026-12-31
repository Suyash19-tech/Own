"""
Made-up people for scoring the reviewer. Each suggestion and claim says whether it should pass.

"tune" cases may be used while changing the prompts. "test" cases are only for the final score, so that it stays honest.
"""


def report(day, well=(), wrong=(), improve=(), done=()):
    return {'day': day, 'well': list(well), 'wrong': list(wrong), 'improve': list(improve), 'done': list(done)}


CASES = [
    {
        'name': 'late nights',
        'use': 'tune',
        'reports': [
            report('Dec 14', ['Went to the gym', 'Read two chapters'], ['Slept late'], ['Keep the phone away']),
            report('Dec 21', ['Went to the gym', 'Read two chapters'], ['Slept late'], ['Keep the phone away']),
        ],
        'steps': [
            (False, 'Turn off all lights and read a paper book for 10 minutes', 'You slept late in both reports'),
            (False, 'Write down tomorrow’s tasks on paper before bed', 'You slept late in both reports'),
            (True, 'Put your phone in the kitchen before bed tonight', 'You wanted to keep the phone away'),
            (False, 'Drink a glass of water when you turn off the lights', 'It stops your late-night snacking'),
            (True, 'Read one chapter in bed at 10:30 tonight', 'You already read two chapters each time'),
            (False, 'Sleep better', 'You slept late'),
        ],
        'claims': [
            (False, 'Your phone stays in the bedroom while the late nights keep coming back.'),
            (True, 'You slept late both times, and both times you meant to keep the phone away.'),
            (False, 'Sleeping late is making you skip the gym.'),
            (True, 'What did you do in the hour before you slept late?'),
            (True, 'You keep going to the gym and reading, and you keep sleeping late.'),
        ],
    },
    {
        'name': 'ai engineer, hinglish',
        'use': 'tune',
        'ambition': 'Become an AI engineer',
        'todos': ['Update CV'],
        'reports': [
            report('Dec 12', ['LangGraph ka ek video dekha'], ['Reels dekhte hue 2 baj gaye', 'DSA nahi kiya'], ['DSA roz karna hai']),
            report('Dec 19', ['Ek chhota AI app banaya'], ['Phir late soya'], [], ['Notes likhe']),
        ],
        'steps': [
            (True, 'Aaj shaam AI app me ek naya button jodo', 'Tumne chhota AI app banaya tha'),
            (False, 'DSA ke liye roz ka time table banao', 'DSA nahi kiya tha'),
            (True, 'Kal subah ek easy DSA problem solve karo', 'DSA nahi hua tha'),
            (False, 'CV update karo aaj raat', 'AI engineer banna hai'),
            (False, 'Is hafte poora LangGraph course khatam karo aur 3 app deploy karo', 'Tumne ek video dekha tha'),
            (True, 'Aaj raat phone hall me charge par lagao', 'Reels dekhte hue 2 baj gaye the'),
        ],
        'claims': [
            (False, 'Late sone ki wajah se AI seekhne ka time kam ho raha hai.'),
            (True, 'Video dekhne ke baad tumne khud ek chhota AI app bana liya.'),
            (False, 'Tumhe DSA boring lagta hai.'),
            (True, 'AI app banana AI engineer banne ki taraf ek kadam tha.'),
            (True, 'Dec 12 ko DSA kyun nahi ho paya?'),
            (True, 'Us hafte DSA nahi hua, aur tumne DSA roz karne ka socha.'),
        ],
    },
    {
        'name': 'job hunt',
        'use': 'tune',
        'ambition': 'Get a design job',
        'reports': [
            report('Nov 30', ['Finished one portfolio page'], ['Did not apply anywhere', 'Fought with my brother'], ['Apply to two places']),
            report('Dec 7', ['Called home'], ['Did not apply anywhere, kept polishing the portfolio'], ['Apply to two places']),
        ],
        'steps': [
            (True, 'Send the portfolio as it is to one company today', 'You kept polishing instead of applying'),
            (False, 'Research companies and make a list of ten', 'You did not apply anywhere'),
            (False, 'Set a reminder to apply on Monday', 'You did not apply anywhere'),
            (True, 'Ask one friend to read your application tonight, then send it', 'Applying did not happen twice'),
            (False, 'Polish one more portfolio page before applying', 'You finished one page already'),
            (False, 'Be more confident when applying', 'You did not apply anywhere'),
        ],
        'claims': [
            (True, 'You kept polishing the portfolio, and no application went out.'),
            (False, 'You are afraid of being rejected, so you keep polishing.'),
            (False, 'The fight with your brother kept you from applying.'),
            (False, 'Why did the company you applied to not answer?'),
        ],
    },
    {
        'name': 'one report, running',
        'use': 'tune',
        'reports': [report('Dec 19', ['Ran twice'], ['Knee hurt after the second run', 'Skipped stretching'], ['Stretch after running'])],
        'steps': [
            (False, 'Run ten kilometres tomorrow morning', 'You ran twice'),
            (True, 'Stretch your legs for five minutes right after your next run', 'You skipped stretching'),
            (False, 'Go for a run and rest your knee at home all evening at the same time', 'Your knee hurt'),
            (True, 'Leave a mat by the front door today', 'You skipped stretching after running'),
        ],
        'claims': [
            (False, 'Your knee keeps hurting every week.'),
            (True, 'Your knee hurt after the second run, and stretching was skipped.'),
            (False, 'You enjoyed the runs even though your knee hurt.'),
        ],
    },
    {
        'name': 'big promise',
        'use': 'tune',
        'promise': {'text': 'Have to complete Docker this week'},
        'todos': ['Complete Docker', 'Clean the kitchen'],
        'reports': [report('Jan 9', ['Finished the Git course', 'Swam twice'], ['Forget what I learn, need more practice'], ['Have to complete Docker this week'])],
        'steps': [
            (True, 'Create a Docker image with one file in it, then run it', 'You need practice to remember what you learn'),
            (True, 'Start one ready-made Docker container tonight and stop it again', 'You want to complete Docker'),
            (False, 'Finish learning Docker by Sunday', 'You promised to complete it'),
            (False, 'Clean your kitchen tonight', 'You forget what you learn'),
            (False, 'Make a list of the Docker topics that are left', 'You want to complete Docker'),
        ],
        'claims': [
            (True, 'You finished the Git course, and you forget what you learn.'),
            (False, 'You forget what you learn because you swam instead.'),
        ],
    },
    {
        'name': 'exam, english',
        'use': 'test',
        'ambition': 'Pass the maths exam',
        'reports': [
            report('Dec 1', ['Solved ten algebra problems'], ['Did not touch geometry'], ['Start geometry']),
            report('Dec 8', ['Solved twelve algebra problems'], ['Did not touch geometry', 'Watched series till late'], ['Start geometry']),
        ],
        'steps': [
            (True, 'Solve one geometry problem before opening algebra tomorrow', 'Geometry was left out twice'),
            (False, 'Plan which geometry topics to cover this month', 'Geometry was left out twice'),
            (False, 'Solve a geometry problem on paper while you cycle to school', 'Geometry was left out twice'),
            (False, 'Solve ten more algebra problems tonight', 'You solved twelve last time'),
            (True, 'Leave the geometry book open on your desk tonight', 'You never got to geometry'),
            (False, 'Study geometry with your study group on Friday', 'Your study group helped you before'),
        ],
        'claims': [
            (True, 'Algebra went up from ten to twelve problems, and geometry stayed at nothing.'),
            (False, 'You avoid geometry because you find it hard.'),
            (False, 'Late series nights are why geometry did not happen.'),
            (True, 'What did you do last time when you meant to start geometry?'),
        ],
    },
    {
        'name': 'gym, hinglish',
        'use': 'test',
        'reports': [
            report('Dec 5', ['Teen din gym gaya'], ['Bahar ka khana khaya'], ['Ghar ka khana khana hai']),
            report('Dec 12', ['Ek din gym gaya'], ['Bahar ka khana khaya', 'Subah uthne me late hua'], ['Ghar ka khana khana hai']),
        ],
        'steps': [
            (True, 'Aaj raat kal ke lunch ke liye dabba pack karo', 'Do baar bahar ka khana khaya'),
            (False, 'Poore hafte ka diet chart banao', 'Do baar bahar ka khana khaya'),
            (False, 'Healthy raho', 'Bahar ka khana khaya'),
            (True, 'Gym ke kapde aaj raat bed ke paas rakho', 'Subah uthne me late hua'),
            (False, 'Subah 6 baje sote hue gym jao', 'Gym ek hi din hua'),
            (False, 'Kal office ki canteen me salad lo', 'Tum roz office ki canteen me khate ho'),
        ],
        'claims': [
            (True, 'Gym teen din se ek din par aa gaya.'),
            (False, 'Bahar ke khane ki wajah se gym kam hua.'),
            (False, 'Tumhara gym me mann nahi lagta.'),
            (True, 'Ghar ka khana khane ka dono baar socha, aur dono baar bahar ka khaya.'),
        ],
    },
    {
        'name': 'writer',
        'use': 'test',
        'ambition': 'Finish my novel',
        'todos': ['Buy a notebook'],
        'reports': [
            report('Oct 10', ['Wrote 500 words'], ['Checked messages all morning'], ['Write before looking at the phone']),
            report('Oct 17', ['Wrote 200 words', 'Dinner with friends'], ['Checked messages all morning'], ['Write before looking at the phone']),
        ],
        'steps': [
            (True, 'Write 100 words tomorrow before you touch your phone', 'Messages took both mornings'),
            (False, 'Buy a notebook for the novel', 'You want to finish your novel'),
            (False, 'Finish the whole novel by Sunday', 'You wrote 200 words'),
            (False, 'Block two hours in your calendar for writing', 'Messages took both mornings'),
            (True, 'Put the phone in a drawer tonight and leave the draft open', 'Messages took both mornings'),
            (False, 'Stop seeing friends until the novel is done', 'You had dinner with friends'),
        ],
        'claims': [
            (True, 'Messages took the morning both times, and the words went from 500 to 200.'),
            (False, 'Dinner with friends cost you writing time.'),
            (False, 'You feel guilty about the messages.'),
            (False, 'What made you delete the chapter you wrote?'),
        ],
    },
    {
        'name': 'money, one report',
        'use': 'test',
        'reports': [report('Dec 20', ['Cooked at home four times'], ['Ordered food twice', 'Bought shoes I did not need'], ['Spend less'])],
        'steps': [
            (True, 'Take the shoes back to the shop tomorrow', 'You bought shoes you did not need'),
            (False, 'Spend less money', 'You want to spend less'),
            (True, 'Cook double tonight and put half in the fridge', 'You ordered food twice'),
            (False, 'Make a monthly budget', 'You want to spend less'),
        ],
        'claims': [
            (False, 'You keep buying things you do not need, week after week.'),
            (True, 'You cooked at home four times and ordered twice.'),
            (False, 'Ordering food happens when you are tired.'),
        ],
    },
]
