# Tamam: vision and canonical scenario (Dante, 26–27 Nov 2026)

Source: Dante, in the Daedalus CLI (conversation `tamam_build`). His wording is kept close to the original and lightly cleaned. This is the product owner's intent. Where it conflicts with seed v1, this file wins (see DECISIONS.md D-001, D-002, D-009).

## 1. The thesis: the future of work is the "radius"

From Dante's article *The Doorman, the Chef, and the Job Description* (5 Oct 2026):

- Most job descriptions list what the hands do, never what the person is for. Rory Sutherland's "doorman fallacy": automate the one-line job description and you lose everything the line left out.
- What changed is not "AI takes the job". **The handoff got cheap.** For two hundred years work was sliced thin because one head couldn't hold it all, and between the slices lived meetings, emails, waiting, "as per my last message". AI is best at exactly that passing-along: drafting, summarising, translating finance into engineering, the first 90% of the task next door.
- **The radius** is what one person can own from start to finish, around the thing they truly know. The chef with a tireless brigade can run the whole kitchen, but nobody delegates the palate. *The core doesn't get shallower; the perimeter gets wider.*
- A radius needs a centre. The milusos (jack of all trades) doesn't win; the specialist with a much bigger kitchen does. (The Iron Man problem: the suit is the least interesting thing about the man inside it.)
- **Four sizes of radius:**
  - **Micro-Expert:** owns one small loop, whole. A task teaches a motion; a loop teaches consequences.
  - **Radius Expert:** one deep specialty, and a whole function owned end to end around it.
  - **Radius Manager:** designs the kitchen. Decides who (people and agents) holds which loop and where the second pair of eyes stands.
  - **Multiplier Expert:** writes the recipes. Judgment packed into tools, rules and agents that widen everyone else's circle.
- **What stays human:** taste (choosing what matters), trust (the signature; a machine has nothing to lose), touch (being in the room), and *why the role exists at all*.
- **A role in three layers:**
  - *What stays:* taste, trust, touch, purpose.
  - *What moves:* core expertise, today's radius, what it conducts instead of doing by hand, and the AI fluency it assumes. This layer is dated six months out.
  - *What counts:* protective or generative value, what the role signs, and where the independent check sits.
- **The auditor's question:** one person owning the whole loop is a four-eyes finding. Either shape the circle around the check, or redesign the check to sit on what the agent does. What isn't fine is drift.

Dante believes this is the future of work, at least until humans are fully replaced. It starts with knowledge work and percolates to physical work (e.g. a human remote backup driver for autonomous vehicles or drones).

## 2. The problem with today's UIs

Today's tools are built for the human as a *cog*: receive an input, do a narrow stretch, hand off.

| Modality | Good for | Example user |
|---|---|---|
| Static SaaS / console / dashboard with a decision tree | Routine, habit-forming, mechanical work. You don't want your email client to change every morning. | L1 help-desk call taker who triages and routes a ticket |
| AI plugin inside the work tool | Repetitive work in one tool | Accounts-payable clerk in Excel or the ERP |
| Open-ended chat (ChatGPT, Claude, Grok, OpenWebUI) | Open exploration that generates artefacts (files, images, video) and triggers actions | Copywriter or marketer |
| Workspace (NotebookLM, fabric.so) | Corralling sources and artefacts for a project, initiative or role, and coming back to them | Researcher |
| Flow designer (Power Automate, Copilot Studio) | Designing business flows and agents | Process architect (and "the poor soul forced to create agents in Copilot Studio") |

All of these modalities are valid. Dante does **not** want a one-size-fits-all universal UI.

## 3. What Tamam is

- **Substrate: an organisational brain** at the bottom, powering the whole organisation and maintaining its knowledge. Agentic harnesses and humans both use it, with governance and security.
- **Surface: an adaptive, morphing UI** that becomes each of the modalities above, and more, depending on what the human is doing:
  - *trusty and stable* where it needs to be (reading an email);
  - *semi-structured* (like Fabric or NotebookLM);
  - *open-ended* (like ChatGPT or Claude);
  - *design-oriented* (like Power Automate);
  - and everything in between.
- **A resident Tam:** each person has their own Tam (a Tamam agent) that "lives" in their UI all the time, suggests the next step, and spins up the right workspace.
- Humans will own end-to-end flows: small but complete flows, flows of flows, improvement loops, and the architecture of all of it. **The common denominator is memory: the context, the brain.**
- **Tamam = "done" in Arabic.** This is how we enable people to get shit DONE.

## 4. Canonical scenario: one person, one day, one course

In this example **I am the training domain expert**. I'm expected to produce the whole training programme and publish it to a web server by the end of the day, on my own, with the help of my Tams.

1. **Home / inbox (stable mode).** I start my day checking email. There's a message from my boss asking for a new training programme for newcomers, teaching them AI skills and secure agent design principles.
2. **Tam suggests.** My Tam suggests starting on the programme, and suggests doing research first to see what's new in the world for us to use.
3. **Research desk (semi-structured mode, NotebookLM/Fabric-like).** It spins up a research "desk" with suggested research prompts laid out by my Tam. I can adjust them. There are "folders" or buckets where I put files, pin articles, discover things and take notes.
4. **Presentation (design/document mode).** At some point I want a presentation for my boss to validate the approach. I say "let's make a ppt and send it to my boss", and Tam suggests spinning up a presentation editor (like Gamma, Napkin, or Claude in PowerPoint).
5. **Back and forth between views.** While making the presentation I realise I missed a piece of research, so I navigate back to the research desk (tabs like a browser, or a rolodex where I move back and forth between "views"), update the research, and return to finish the presentation.
6. **Email + scheduling (stable mode).** I say "let's send it to my boss over email". An email composer pops up where I write, attach, etc., like a normal email client. I want to schedule a call too, so right there I can see suggested open slots for me and my boss (scheduling assistant), pick one, add a teleconference link or meeting room, and send. Done.
7. **Park and pick up.** I park this work until after the meeting and go back to email or "home", where I find other threads of work to pick up.
8. **Resume.** After the meeting I have the green light. I go back to the research desk, the presentation, or "home", and tell my Tam "let's continue with the training programme". It suggests the next step: start building.
9. **Design workspace.** We move to a "design" workspace where I design the programme from the research: the UI type and experience, the content and the flow. I decide where to post it, maybe an internal or external web portal.
10. **Build → preview → publish (Replit-like).** I say "build it", it gets built, I review the preview, I like it, I click publish. Done: it's published.
11. **Automation workspace (Power Automate-like, minus the hassle).** But new joiners must get this course first thing, so they need an email in their first week. I tell my Tam what I want and it suggests the smart automation workspace. There's a chat box plus premade actions and triggers, as in Power Automate. The difference is that everything I see is what I have, preconfigured, and it just works. No creating an email connector, parsing JSON, creating variables, composing the HTML or crafting the LLM prompt. I just say in the chat: *"I want all new joiners to get an email inviting them to this course in their first week, a reminder if they don't take it by week three, a notification to me when they complete it, and a monthly engagement report."* As I talk, a real flowchart is drawn. I can click a block to edit it, and drag, add or remove actions, approvals, sends, etc., like Power Automate without configuring every part individually. **It all works because everything is grounded in the brain, and the agents all access the brain.** When I say "new joiners" and "email", the agent knows exactly what I mean and how to connect and configure everything.
12. **Policy and permissions.** Everything follows policy. If my role only lets me create flows for training, I cannot create a payroll automation.

**Result:** from request to a fully built, delivered and operating training programme, end to end, by one person with agents sharing a brain.

## 5. Constraints added on 27 Nov 2026

- **No Microsoft Teams and no Microsoft 365.** The organisation runs on a **Totul Digital** tenant: sovereign Cloud Office for mail, calendar, contacts, files and notes; sovereign VPS; and a security and compliance SOC. Tamam takes over one tenant as an organisation (users, VMs, security). The team manages the tenant.
- The UI stack starting point is in `seed/ui-stack-proposal-v0.md`.
- The Tam avatars are in `brand/avatars/` and will be redone as Rive animations.
- Runtime: Letta or grok-build, still open. Models: DeepSeek, Kimi or similar.
- Deploy on an estate server behind a Cloudflare Tunnel, or Cloudflare serverless if the free tier fits.
- Reverse-engineer NotebookLM and fabric.so (Dante has accounts) and reuse what we learn for the workspace modes.
