# Frontend Web Development
id: frontend
field: Technology
desc: Build websites and web apps people use: HTML, CSS, JavaScript, then a framework and real deployments.
res: The Odin Project (free full path) | https://www.theodinproject.com/
res: MDN Learn web development | https://developer.mozilla.org/en-US/docs/Learn_web_development
res: freeCodeCamp curriculum | https://www.freecodecamp.org/learn
res: web.dev Learn | https://web.dev/learn
res: Kevin Powell (CSS on YouTube) | https://www.youtube.com/@KevinPowell
## Basic
- How the web works :: Browsers ask servers for files over HTTP; DNS turns names into addresses. Knowing this makes every later topic easier. | https://developer.mozilla.org/en-US/docs/Learn_web_development/Getting_started/Web_standards/How_the_web_works
- HTML structure and semantics :: Headings, paragraphs, lists, links, images, forms. Use the right tag for the meaning, not the look. | https://developer.mozilla.org/en-US/docs/Web/HTML
- CSS basics: selectors, box model, colours, fonts :: Every element is a box with content, padding, border and margin. Master this and layouts stop being mysterious. | https://developer.mozilla.org/en-US/docs/Web/CSS
- Layout with Flexbox and Grid :: Flexbox for rows/columns of items, Grid for whole-page layouts. | https://css-tricks.com/snippets/css/a-guide-to-flexbox/ | https://css-tricks.com/snippets/css/complete-guide-grid/
- Responsive design :: Make one page work on phones and desktops with fluid widths and media queries. | https://web.dev/learn/design
- JavaScript fundamentals :: Variables, types, functions, arrays, objects, loops and conditions. | https://javascript.info/
- Project: a personal portfolio page :: Build and publish a one-page site about you with GitHub Pages. | https://pages.github.com/
## Intermediate
- The DOM and events :: Read and change the page with JavaScript and react to clicks, typing and scrolling. | https://developer.mozilla.org/en-US/docs/Web/API/Document_Object_Model/Introduction
- Fetching data from APIs :: Use fetch, async/await and JSON to load real data into your page. | https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch
- Git and GitHub for your projects :: Commit often, use branches, push to GitHub. | https://git-scm.com/book/en/v2
- Accessibility basics :: Keyboard navigation, alt text, colour contrast, labels. Good for users and required in many jobs. | https://www.w3.org/WAI/fundamentals/accessibility-intro/
- A framework: React :: Build interfaces from components and state. | https://react.dev/learn
- npm and build tools (Vite) :: Install packages and run a fast dev server and production build. | https://vite.dev/guide/
- Project: a weather or expense app using a public API :: Combine components, state, fetch and deployment.
## Advanced
- TypeScript :: Add types to JavaScript to catch mistakes before you run the code. | https://www.typescriptlang.org/docs/handbook/intro.html
- State management and data fetching :: Server state vs UI state; caching and loading states.
- Testing (unit and end-to-end) :: Vitest for functions and components, Playwright for real browser flows. | https://playwright.dev/docs/intro
- Web performance :: Core Web Vitals, image optimisation, code splitting. | https://web.dev/learn/performance
- Next.js and server rendering :: Render pages on the server for speed and SEO. | https://nextjs.org/learn
- Project: a full app with login and a database :: Ship something people can sign up for and use.

# Backend Development with Node.js
id: backend-node
field: Technology
desc: Build APIs and servers: HTTP, databases, authentication and deployment with JavaScript/TypeScript.
res: Node.js Learn | https://nodejs.org/en/learn
res: Express guide | https://expressjs.com/en/starter/installing.html
res: MDN HTTP overview | https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview
res: The Twelve-Factor App | https://12factor.net/
## Basic
- HTTP: methods, status codes, headers :: GET reads, POST creates, PUT/PATCH updates, DELETE removes. 2xx success, 4xx your fault, 5xx server fault. | https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview
- JavaScript on the server with Node.js :: Run JS outside the browser, read files, use npm packages. | https://nodejs.org/en/learn/getting-started/introduction-to-nodejs
- Your first API with Express :: Routes, request/response, JSON. | https://expressjs.com/en/starter/hello-world.html
- REST API design :: Resource URLs, consistent errors, pagination.
- Environment variables and config :: Keep secrets out of your code. | https://12factor.net/config
## Intermediate
- SQL databases (PostgreSQL) :: Tables, keys, joins, indexes; use a query builder or ORM. | https://www.postgresql.org/docs/current/tutorial.html
- Authentication :: Password hashing, sessions vs tokens (JWT), OAuth sign-in. | https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- Validation and error handling :: Never trust input; validate everything that comes in.
- Testing APIs :: Unit tests for logic, integration tests against a test database.
- Security basics: OWASP Top 10 :: Injection, broken access control, misconfiguration and more. | https://owasp.org/www-project-top-ten/
- Project: a notes or task API with login :: CRUD, auth, tests, deployed.
## Advanced
- Caching with Redis :: Speed up slow queries and share sessions. | https://redis.io/docs/latest/
- Background jobs and queues :: Send emails and process files without blocking requests.
- Docker for backend apps :: Package your app and database the same way everywhere. | https://docs.docker.com/get-started/
- Observability: logs, metrics, traces :: Know what your server is doing in production.
- Scaling and system design basics :: Load balancers, replicas, rate limiting. | https://github.com/donnemartin/system-design-primer

# Python Programming
id: python
field: Technology
desc: From zero to writing useful scripts, automations and small apps in Python.
res: Official Python tutorial | https://docs.python.org/3/tutorial/
res: Automate the Boring Stuff (free book) | https://automatetheboringstuff.com/
res: CS50's Introduction to Programming with Python | https://cs50.harvard.edu/python/
res: Corey Schafer (YouTube) | https://www.youtube.com/@coreyms
## Basic
- Install Python and run your first script :: Use the official installer and a code editor like VS Code. | https://www.python.org/downloads/
- Variables, numbers and strings :: The building blocks; practise in the interactive shell. | https://docs.python.org/3/tutorial/introduction.html
- Conditions and loops :: if/elif/else, for and while. | https://docs.python.org/3/tutorial/controlflow.html
- Lists, dictionaries, sets, tuples :: Choose the right container for your data. | https://docs.python.org/3/tutorial/datastructures.html
- Functions :: Reusable blocks with parameters and return values.
- Project: a number guessing game or tip calculator :: Small, finished, yours.
## Intermediate
- Files and folders :: Read/write text, CSV and JSON; walk folders. | https://automatetheboringstuff.com/2e/chapter9/
- Errors and exceptions :: try/except, raising your own errors. | https://docs.python.org/3/tutorial/errors.html
- Modules, packages and pip :: Split code into files and install libraries. | https://docs.python.org/3/tutorial/modules.html
- Virtual environments :: Keep each project's packages separate. | https://docs.python.org/3/tutorial/venv.html
- Classes and objects :: Bundle data and behaviour together. | https://docs.python.org/3/tutorial/classes.html
- Working with Excel and CSV (pandas, openpyxl) :: Automate reports you currently do by hand. | https://pandas.pydata.org/docs/getting_started/intro_tutorials/index.html
- Project: automate one weekly task at work :: Rename files, merge spreadsheets, or send a summary.
## Advanced
- Testing with pytest :: Write tests so changes don't break things. | https://docs.pytest.org/en/stable/getting-started.html
- Type hints :: Make big code bases easier to read and check. | https://docs.python.org/3/library/typing.html
- APIs and web scraping :: requests for APIs; respect robots.txt when scraping. | https://requests.readthedocs.io/en/latest/user/quickstart/
- Web apps with FastAPI or Flask :: Turn scripts into small web services. | https://fastapi.tiangolo.com/tutorial/
- Packaging and sharing your code :: pyproject.toml, publishing a package. | https://packaging.python.org/en/latest/tutorials/packaging-projects/

# JavaScript Deep Dive
id: javascript
field: Technology
desc: Understand JavaScript properly: the language, the runtime and modern patterns.
res: javascript.info | https://javascript.info/
res: Eloquent JavaScript (free book) | https://eloquentjavascript.net/
res: MDN JavaScript Guide | https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide
## Basic
- Values, types and operators :: Strings, numbers, booleans, null/undefined; == vs ===. | https://javascript.info/types
- Functions and scope :: Declarations, arrow functions, block scope. | https://javascript.info/function-basics
- Arrays and objects :: Create, read, update; map/filter/reduce. | https://javascript.info/array-methods
- Debugging in the browser :: Breakpoints and the console. | https://developer.chrome.com/docs/devtools/javascript
## Intermediate
- Closures :: Functions remember where they were created. | https://javascript.info/closure
- this, call/apply/bind :: How this is decided at call time. | https://javascript.info/object-methods
- Prototypes and classes :: How inheritance really works. | https://javascript.info/prototype-inheritance
- Promises and async/await :: Handle work that finishes later. | https://javascript.info/async
- Modules (import/export) :: Split code into files. | https://javascript.info/modules-intro
## Advanced
- The event loop :: Call stack, task and microtask queues. | https://developer.mozilla.org/en-US/docs/Web/JavaScript/Event_loop
- Memory and performance :: Garbage collection, avoiding leaks.
- Iterators and generators :: Lazy sequences and custom iteration. | https://javascript.info/generators
- Functional patterns :: Immutability, pure functions, composition.
- Project: build a small library :: e.g. a date formatter or state store with tests.

# SQL & Databases
id: sql
field: Data & AI
desc: Query, join and summarise data with SQL, then design databases that stay fast and correct.
res: SQLBolt interactive lessons | https://sqlbolt.com/
res: Mode SQL tutorial | https://mode.com/sql-tutorial/
res: PostgreSQL tutorial (official) | https://www.postgresql.org/docs/current/tutorial.html
res: SQLZoo practice | https://sqlzoo.net/
## Basic
- What a relational database is :: Data in tables of rows and columns, linked by keys.
- SELECT, WHERE, ORDER BY, LIMIT :: Pick columns, filter rows, sort and limit. | https://sqlbolt.com/lesson/select_queries_introduction
- Aggregates: COUNT, SUM, AVG, MIN, MAX :: Summarise many rows into one number. | https://sqlbolt.com/lesson/select_queries_with_aggregates
- GROUP BY and HAVING :: Totals per agent, per day, per team.
- INSERT, UPDATE, DELETE :: Change data safely; always test with SELECT first.
## Intermediate
- JOINs: inner, left, full :: Combine tables; left join keeps rows with no match. | https://sqlbolt.com/lesson/select_queries_with_joins
- Subqueries and CTEs (WITH) :: Break complex queries into readable steps.
- CASE expressions :: If/else logic inside a query.
- Date and time functions :: Group by week, month, hour of day.
- Window functions :: Running totals, rankings and previous-row comparisons. | https://mode.com/sql-tutorial/sql-window-functions/
- Project: a KPI report from raw data :: e.g. daily attendance %, average handle time per agent.
## Advanced
- Database design and normalisation :: Avoid duplicated data; choose keys well. | https://en.wikipedia.org/wiki/Database_normalization
- Indexes and query plans :: Why a query is slow and how to fix it (EXPLAIN). | https://use-the-index-luke.com/
- Transactions and isolation :: Keep data correct when many users write at once.
- Views and stored procedures :: Reusable logic inside the database.
- Security: permissions and row-level security :: Users only see what they should.

# DevOps Fundamentals
id: devops
field: Technology
desc: Ship software reliably: Linux, Git, CI/CD, containers, cloud and monitoring.
res: DevOps roadmap channel: TechWorld with Nana | https://www.youtube.com/@TechWorldwithNana
res: Docker docs: Get started | https://docs.docker.com/get-started/
res: Kubernetes basics tutorial | https://kubernetes.io/docs/tutorials/kubernetes-basics/
res: GitHub Actions docs | https://docs.github.com/en/actions
## Basic
- Linux command line :: Navigate, edit files, permissions, processes. | https://linuxjourney.com/
- Git workflows :: Branches, pull requests, code review. | https://git-scm.com/book/en/v2
- Networking basics: IP, DNS, ports, HTTP :: Most production issues are networking issues. | https://www.cloudflare.com/learning/
- Scripting with Bash or Python :: Automate repeated server tasks.
## Intermediate
- Containers with Docker :: Package an app with everything it needs. | https://docs.docker.com/get-started/
- CI/CD pipelines :: Test and deploy on every push with GitHub Actions. | https://docs.github.com/en/actions/writing-workflows/quickstart
- A cloud provider (AWS, Azure or GCP) :: Compute, storage, networking and IAM basics. | https://aws.amazon.com/getting-started/
- Infrastructure as Code (Terraform) :: Create servers from code, not clicks. | https://developer.hashicorp.com/terraform/tutorials
- Reverse proxies and load balancers (Nginx) :: Route traffic and serve HTTPS. | https://nginx.org/en/docs/beginners_guide.html
## Advanced
- Kubernetes :: Run and scale containers across many machines. | https://kubernetes.io/docs/tutorials/kubernetes-basics/
- Monitoring and alerting (Prometheus, Grafana) :: Know before users complain. | https://prometheus.io/docs/introduction/overview/
- Logging and tracing :: Find the root cause across services.
- Security in the pipeline (DevSecOps) :: Scan dependencies and images, manage secrets.
- SRE practices: SLOs and incident response :: Reliability as a measurable goal. | https://sre.google/sre-book/table-of-contents/

# Git & GitHub
id: git
field: Technology
desc: Version control every developer, analyst and writer can use.
res: Pro Git book (free) | https://git-scm.com/book/en/v2
res: GitHub Skills (interactive) | https://skills.github.com/
res: Learn Git Branching (visual) | https://learngitbranching.js.org/
## Basic
- Why version control :: Every change saved, nothing lost, easy to undo.
- init, add, commit, status, log :: The daily loop. | https://git-scm.com/book/en/v2/Git-Basics-Getting-a-Git-Repository
- Pushing to GitHub :: Remotes, push and pull. | https://docs.github.com/en/get-started/start-your-journey/hello-world
- .gitignore :: Keep secrets and junk out of your repo.
## Intermediate
- Branches and merging :: Work on features without breaking main. | https://learngitbranching.js.org/
- Pull requests and code review :: Propose, discuss, merge.
- Resolving merge conflicts :: Read the markers, choose, test.
- Undoing things: restore, reset, revert :: Revert is safe on shared branches.
## Advanced
- Rebase and clean history :: Interactive rebase locally, never on shared history.
- Git internals :: Blobs, trees, commits, refs. | https://git-scm.com/book/en/v2/Git-Internals-Plumbing-and-Porcelain
- GitHub Actions automation :: Run tests and deploy on push. | https://docs.github.com/en/actions
- Open source contribution :: Find a good first issue and send a PR. | https://opensource.guide/how-to-contribute/

# Linux & Command Line
id: linux
field: Technology
desc: Become comfortable on the terminal: the skill behind servers, DevOps and security.
res: Linux Journey | https://linuxjourney.com/
res: The Linux Command Line (free book) | https://linuxcommand.org/tlcl.php
res: OverTheWire Bandit (practice game) | https://overthewire.org/wargames/bandit/
## Basic
- The shell and file system :: pwd, ls, cd, mkdir, cp, mv, rm. | https://linuxjourney.com/lesson/the-shell
- Reading and editing files :: cat, less, head, tail, nano.
- Permissions and users :: chmod, chown, sudo. | https://linuxjourney.com/lesson/file-permissions
- Package managers :: apt, dnf: install and update software.
## Intermediate
- Pipes and redirection :: Combine small tools into powerful one-liners.
- grep, find, sed, awk :: Search and transform text. | https://www.gnu.org/software/grep/manual/grep.html
- Processes and services :: ps, top, kill, systemctl.
- Networking tools :: ping, curl, ss, ssh. | https://linuxjourney.com/lesson/network-basics
- Bash scripting :: Variables, loops, functions. | https://www.gnu.org/software/bash/manual/bash.html
## Advanced
- Cron and automation :: Schedule jobs.
- Logs and troubleshooting :: journalctl, /var/log.
- Hardening a server :: SSH keys, firewall, updates.
- Practice: OverTheWire Bandit levels 0–20 :: Learn by solving real puzzles. | https://overthewire.org/wargames/bandit/

# Mobile Apps with React Native & Expo
id: mobile
field: Technology
desc: Build Android and iOS apps with one JavaScript code base.
res: Expo docs and tutorial | https://docs.expo.dev/tutorial/introduction/
res: React Native docs | https://reactnative.dev/docs/getting-started
res: React docs | https://react.dev/learn
## Basic
- React basics :: Components, props, state. | https://react.dev/learn
- Set up Expo :: Run an app on your phone in minutes. | https://docs.expo.dev/get-started/create-a-project/
- Core components and styling :: View, Text, Image, ScrollView, Flexbox. | https://reactnative.dev/docs/intro-react-native-components
- Lists and input :: FlatList, TextInput, buttons.
## Intermediate
- Navigation with Expo Router :: File-based screens and tabs. | https://docs.expo.dev/router/introduction/
- Fetching data and local storage :: APIs, AsyncStorage, loading/error states.
- Device features :: Camera, notifications, location.
- Authentication with a backend (e.g. Supabase) :: Sign-in and per-user data. | https://supabase.com/docs/guides/getting-started/quickstarts/expo-react-native
## Advanced
- Performance :: Avoid re-renders, optimise lists and images.
- Building and publishing with EAS :: Store-ready builds. | https://docs.expo.dev/build/introduction/
- Testing :: Jest and component tests.
- Offline-first apps :: Sync queues and conflict handling.

# System Design
id: system-design
field: Technology
desc: Design systems that scale: the core building blocks and how big apps are put together.
res: System Design Primer | https://github.com/donnemartin/system-design-primer
res: ByteByteGo (YouTube) | https://www.youtube.com/@ByteByteGo
res: Designing Data-Intensive Applications (book site) | https://dataintensive.net/
## Basic
- Client, server, database :: The simplest architecture and its limits.
- Latency vs throughput :: Speed of one request vs how many per second.
- DNS, CDNs and load balancers :: Getting users to the right server fast. | https://www.cloudflare.com/learning/cdn/what-is-a-cdn/
- Vertical vs horizontal scaling :: Bigger machine or more machines.
## Intermediate
- Caching strategies :: Cache-aside, TTLs, invalidation.
- Database replication and sharding :: Read replicas and splitting data.
- SQL vs NoSQL :: Pick by access pattern, not hype.
- Message queues :: Decouple slow work (Kafka, RabbitMQ, SQS).
- CAP theorem and consistency :: Trade-offs in distributed systems. | https://en.wikipedia.org/wiki/CAP_theorem
## Advanced
- Design a URL shortener :: Classic interview exercise end to end.
- Design a chat app :: WebSockets, presence, fan-out.
- Rate limiting and backpressure :: Protect systems from overload.
- Observability and failure modes :: Timeouts, retries, circuit breakers.

# QA & Software Testing
id: qa
field: Technology
desc: Find bugs before users do: manual testing, test design and automation.
res: Playwright docs | https://playwright.dev/docs/intro
res: Ministry of Testing | https://www.ministryoftesting.com/
## Basic
- What testing is for :: Reduce risk, not prove there are no bugs.
- Writing test cases :: Steps, expected result, actual result.
- Bug reports that get fixed :: Clear title, steps to reproduce, evidence.
- Test types :: Functional, regression, smoke, exploratory.
## Intermediate
- Test design techniques :: Boundary values, equivalence classes, decision tables. | https://en.wikipedia.org/wiki/Boundary-value_analysis
- API testing :: Postman or curl; status codes and payloads. | https://learning.postman.com/docs/introduction/overview/
- SQL for testers :: Check data behind the screens.
- Agile testing :: Testing inside sprints.
## Advanced
- UI automation with Playwright :: Reliable end-to-end tests. | https://playwright.dev/docs/writing-tests
- CI integration :: Tests on every push.
- Performance testing :: Load tests with k6. | https://grafana.com/docs/k6/latest/
- Test strategy for a product :: What to automate and what not to.

# Cloud Computing Basics (AWS)
id: cloud
field: Technology
desc: Understand the cloud and run real workloads on AWS.
res: AWS Skill Builder (free courses) | https://skillbuilder.aws/
res: AWS Getting Started | https://aws.amazon.com/getting-started/
res: Microsoft Learn: Azure Fundamentals | https://learn.microsoft.com/en-us/training/paths/microsoft-azure-fundamentals-describe-cloud-concepts/
## Basic
- What the cloud is :: Renting computing instead of owning it; IaaS, PaaS, SaaS. | https://en.wikipedia.org/wiki/Cloud_computing
- Regions and availability zones :: Where your servers physically live.
- Identity and access (IAM) :: Users, roles, least privilege.
- Pricing and the free tier :: Avoid surprise bills with budgets and alerts.
## Intermediate
- Compute: EC2 and Lambda :: Servers vs functions.
- Storage: S3 :: Files, buckets, permissions.
- Databases: RDS and DynamoDB :: Managed SQL and NoSQL.
- Networking: VPC, subnets, security groups :: Who can talk to what.
## Advanced
- Infrastructure as code :: CloudFormation or Terraform.
- Serverless architectures :: API Gateway + Lambda + DynamoDB.
- Well-Architected Framework :: Reliability, security, cost, performance. | https://aws.amazon.com/architecture/well-architected/
- Certification: AWS Cloud Practitioner :: A good first cert. | https://aws.amazon.com/certification/certified-cloud-practitioner/
