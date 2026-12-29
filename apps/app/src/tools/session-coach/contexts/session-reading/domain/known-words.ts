import { ERROR_WORDS } from "./error-words.ts";
import { KNOWN_PROGRAMS } from "./shell-command.ts";

/**
 * Từ bằng chữ Latinh được phép có trong trích đoạn gửi AI (212 AC-3, ADR-0085). Ngược với quét mẫu của 201: chữ lạ thì che, vì mật khẩu,
 * tên khách hàng, tên dự án gõ thường đều chỉ là "một từ lạ". Thêm từ thì phải là từ chung, không phải tên sản phẩm riêng, khách hàng hay
 * người. Tên người trùng từ thường (`mark`, `bill`, `grace`) thì không thêm.
 */
const words = (s: string): ReadonlySet<string> => new Set(s.trim().split(/\s+/));

const ENGLISH = words(`
  able about above accept according account accurate achieve act actual actually adapt adjust advice affect ago agree ahead aim alert align alone along alright almost although always amount analyse analysis analyze animation
  answer anymore anyone anything anyway apart appear approach appropriate approve approved architecture area arrange article aside ask assign assist assume audit author auto avoid aware away awesome
  back backend background backlog backup balance banner bar basic basically batch beautiful become becomes began begin behavior behaviour behind believe belong below benchmark benefit best better between beyond big billing bit
  blank blob blue bold book border boring bot bottom bottleneck bound box brainstorm brief briefly bring browser budget bug buggy bulk bullet bump bundle business busy button buy
  calendar campaign capture card care careful carefully carry case cases catch category cause center centre certain chain chance chapter chart chat cheap checklist choice choose chosen chunk clarify classify cleaner cleanup clear clearer clearly click
  clipboard clock cloud cluster collapse collect color colour combine come comes coming comment common communicate company compare comparison complain complex component comply compose comprehensive concept concern conclude conclusion concise concrete
  concurrent conduct confident confirm confuse confused confusing consequence conservative consistent consistently consolidate contact contain container contrast contribute control convention conversation cool corner correct corrected correction correctly
  correctness cost couple course cover coverage crash critical cross crud curious custom customer customize cut
  daily dark dashboard date day days deal dead deadline dear debounce decide decision decrease deep deeper default defer definitely definition deliver deliverable delivery demo depend deploy deployment depth derive describe description deserve design
  designer desk desktop detail detailed determine dev develop developer development diagram dialog difference difficult digit dig direct direction directly disagree discard discover discuss discussion display distinct divide doc docs document documentation
  done dot doubt downtime draft drag draw drift drop dropdown dry duration duty dynamic
  eager earlier early ease easier easily easy edge editor effect effective efficient effort eg eight elaborate elegant eleven eliminate else email emit emoji emphasis employee encapsulate encounter encourage end-to-end endpoint enforce engage engineer engineering
  english enhance enjoy enormous enterprise entire entirely entrypoint epic equal equally equivalent especially essential essentially establish estimate etc evaluate evaluation even evening eventually ever every everybody everyone everything everywhere
  evidence evolve exact exactly examine example excellent except excessive exchange excuse exhaustive expand expect expensive experience experiment expert explain explanation explore expose express extend extensive extract extremely eye
  face fact factor fair fairly fake familiar far fast faster favor feature feedback feel felt few fewer figure fill filter final finally findings fine finish finished fit five fixture flaky flat flexible float flow focus fold follow font footer
  forever forget forgot forgotten fork form formal former forth forward four fragile frame framework free frequent frequently fresh friday friendly front frontend full fully fun fundamental further furthermore future
  gap gather gave general generally gently genuine getting gherkin gist gives giving goal goes going golden gone good grade gradually grain graph great green grid ground grow guarantee guess guidance guide guideline guy
  half halt happen happened happens happy hard harder hardly harness hate headline headless hear heavy hello helpful helper hence here hero hey hi hidden hide hierarchy high higher highest highlight highly hint hit hmm hold hole home honest honestly hope
  horizontal hot hotfix hour hours hover however huge human humans hundred hurry hybrid hypothesis
  icon idea ideal ideally identical identify idle illustrate imagine immediately impact implement implementation implication imply importance important impossible impression improve improvement inbox incident including inconsistent increase incremental
  indeed independent indicate individual infer infrastructure ing initially inline inner innovation inspect inspiration instantly instruct instruction instructions insight integrate integration intelligent intend intended intent interact interaction interest
  interested interesting interim intermediate interpret interview intro introduce introduction invariant invest investigate investigation involve irrelevant isolate isolated iterate iteration itself
  job join journey judge jump junior just justify keep keeps kept kick kind knew know knowledge knows
  lack landing lane large larger largely late later latency latest launch lay lazy lead leak learn lean least leave leaves legacy legend lesson let letter lifecycle lift light lightweight like likely limitation little live lives locate logic logical logo long-term
  look looking looks loose lose loss lot low lower lowercase luck
  maintain maintainable maintenance major majority manage management manager manner manual manually margin marker markdown marketing markup matter mature meaning meaningful means meant measure meet meeting mention mentioned menu mess middle middleware might migrate
  mind minimal minimize minor minute minutes misread mission mistake misunderstand misunderstood mix mobile mock modal model modern modify moment monday monitor month months monorepo morning mostly motivation move much multi must mutation my myself
  narrow natural nature navigate navigation nearly necessary necessarily need needless negative neither nested nevertheless new newer newest nice night nine nit nobody noise nope normal normally note notes notice notification notify novel nuance numeric
  oauth objective obvious obviously occasionally occur odd offer office often oh ok okay omit once ones ongoing onto oops opinion opportunity opposite optimal optimise optimization optimize orchestrate orchestrator ordinary organize orientation oriented
  original originally ought ours ourselves outcome outdated outer outline overall overhead overkill overlap overlay overlook overview
  pagination paint pair palette paper paragraph parallel part particular particularly party paste patch pattern pause pay payload payment people per percent perfect perfectly perform performance perhaps period persist persistent person personal perspective
  phase phone phrase pick picture piece pin pipeline pixel place placeholder plain plan planner planning platform play please plus pm polish poll polling pool poor popup popular portable portal positive possible possibly post potential potentially practical
  practice precise precisely prefer preference preferred premium prepare presence presentation pressure pretty prevent preview previously price primarily principle prior priority private pro probably problem problematic procedure proceed produce product
  production productive professional progress promise promote proof proper properly proposal propose prose prototype prove public publish pull-request purchase pure purpose put
  quality quarter question questions quick quickly quiet quit quite quiz
  race radio raise random rank rare rarely rate rather ratio rationale raw reach react-query reaction ready real realistic reality realize really rearrange reasonable rebase rebuild recall recap receive recently recheck recommend recommendation reconsider record
  recover recovery red redesign redo reduce redundant refactor refactoring refine reflect reformat regarding regardless regenerate region regression reinvent related relationship relevant reliable reliably reliability rely remain remaining remains remark remember
  remind reminder render rendering reopen reorder reorganize repeat repeatedly rephrase reply repo repos represent reproduce reproduction reputation request rerun rescue research resolution respect respond responsibility responsible responsive rest restructure
  retain rethink retrieve reuse reusable reveal revert review reviewed reviewer reviewing reviews revise rework rich rid right-click risk risky robust rollback rollout rough roughly round route router routing routine rush
  sad safe safely safety said sale sample saturday say saying says scale scan scenario schedule scratch screen screenshot scroll sdk section seem seems seen segment self-check semantic senior sense sensitive sentence separate separately serial serious seriously
  serve seven several severe severity shadow shall shape share sharp sheet shift ship shortcut shorter shot should show shown shrink side sidebar sign signature significant significantly silent silently simple simpler simplest simplify simply simulate since sit
  site situation six skeleton sketch skill skills skim sleep slice slide slight slightly slot slow slower slowly small smaller smart smoke smooth snapshot snippet social soft software solid solo solution solve somebody somehow someone sometimes somewhere soon
  sorry sort sound spec specs special specialist specific specifically specification speed spend spike spin split spot spread sprint square stable staff stage staging stakeholder standalone standard standup statistics stay steady step-by-step stick sticky
  stories story straight straightforward strange strategy strict strictly strip strong strongly student stub study stupid subagent subagents subject submit subset subtask subtle such sudden suddenly suggestion suitable sum summarize summary sunday super
  sure surface surprise surprising survey suspect swap synthetic
  tab tablet tackle tail tailor take taken takes taking talk tap teach team teammate teams tech technical technique technology tell telling tend term terms terrible text-only thank thanks theme theory thing things think thinking third thorough thoroughly those
  though thought thousand threshold through throughout throw thursday thus ticket tidy tight till tiny tip title today together told tomorrow tone tonight took tooling tooltip topic totally touch tough toward towards trace track trade-off tradeoff tradeoffs
  traditional traffic train transcript transition translate translation translator trap treat trend trick tricky trigger trim trivial trouble truly trust truth tuesday tune turn tweak twice typical typically typing typo
  ugly ui ultimately unclear uncommon understand understanding understood undo unfortunately unified uniform unit unnecessary unneeded unrelated unsafe unsure untouched unused unusual upcoming upgrade upper uppercase urgent us usable usability useful useless
  usual usually utility utils
  vague valuable vary various vast vendor verbose verdict verification versus vertical very viable video violate violation visible vision visit visual voice volume vs vulnerable
  walk walkthrough wall wanna warm wasted waste watch watcher weak web website wednesday week weekend weekly weeks weigh weird welcome well went whatever whenever whereas wherever whichever while whoever whole why widely widget wiki willing win wise wish
  wishlist wonder word wording words work worked worker workflow workflows workload works workaround world worry worse worst worth worthwhile wow wrap wrapper writeup
  yeah year years yep yes yesterday yours yourself
  zoom
  admin board gate worklog panel memo toast roadmap composition canvas acceptance criteria wizard tick badge replan assistant nav bugfix laptop loopback bridge aggregate kernel glossary contract artboard assignee artifact primitive allowlist denylist
  rubric spawn onboarding alias distro parity metadata invalidate muted org idempotent padding baseline store topbar advisor firewall secondary listen listener bus seed mask masking slug layout ubiquitous console union checkbox radiobutton wiring discovery
  selector trail outbox constructor chatbot introspection diagnose diagnostic param params unmount popover viewport decorator injection fallback antivirus ghost cipher peer throttle autolink backoff deps textarea flex health frontmatter startup callback observer
  scratchpad locator catalog principal dirty telemetry secure scheme preflight fragment refetch fieldset fence async captcha pathname prop props locale advise media span tokenizer coaching mini optimistic latin notifier inert peek location entropy glob nudge
  dispatcher avatar settle broadcast projection beta alpha same our add adds adding additional addition being doing made built wrote hold held bring brought bought caught begun fell sent spent stood thrown won lead led left meant met paid ran sat seen sold spoken
  license installation division prerelease tuple contributor contribution generator compatible compatibility corresponding satisfy satisfies satisfied advanced reverse encoded synchronously asynchronously synchronous asynchronous automatically refresh bracket
  brace slash globbing mapping downstream upstream hexadecimal toggle official officially intersect intersection security equality exclusion exclude excluded inclusion inclusive replacement wildcard suppose fall generation associated backwards grammar ascending
  descending representation overload stale compliant automated dynamically distinguish interpolation magic detect detection operating compute computed serialize serialized deserialize alternative alternatively amazing charge restriction distribute distributed
  permit substantial portion claim damage liable universal flexibility lowest basis static functionality negated accuracy alongside nesting substitution therefore community communication stringify comma pseudo canonical alphabetical attach attachment handful
  latter whom hopefully apparently basically somewhat besides despite unlike among amongst across upon beside underneath throughout whereby thereby otherwise anyhow etcetera okay alternate assert asserted awaiting await batchsize blocker boolean boilerplate
  bootstrap breakpoint caching cached cast chore cleaned codebase commented compare compiled composed concat confirmation congratulations constant consume consumer consumption continuing coroutine coupling credentials-free cumulative data-driven dataset dateline
  decouple decoupled deduplicate deduplication deprecate dequeue destructure destructuring diffing disambiguate dispatch docstring double-check drill duplicate-free empirical enqueue enumerate equals exploratory failure-mode falsy truthy fetching finder
  finding fixed flagged flake formatter getter setter graceful gracefully greenfield guardrail hacky handoff handover hardcode hardcoded headers heuristic hierarchy hydrate hydration immutability immutable incoming indexing inheritance iterator lambda lint linted linter
  linting lockfile logger logging lookup loader memoize mocking monolith mutate mutating nullable observability offline onclick outgoing overwrite override paging parsing persisted pinned plugin polymorphism precedence precondition predicate preprocess
  prioritize profiling propagate propagation prototype proxying pushing querying queueing race-condition readability reachable read-only receive reducer referential reload reloading remapping repository resilience resilient resubmit retries retrying reverted
  rewriting runner runnable sanitize sanitization sanitizer scaffold scaffolding scalability scalable scaling scoped scoping scraper scrolling seeding self-contained semantics sequential serializer shallow sibling sidecar signup singleton snapshotting sorting
  sourcing standardize stateful stateless stubbing styling subclass subquery superset suppress swallow synchronize synchronization tagged teardown templating tenant tenants testable tester threshold thrown timestamp timezone tokenize trailing transform
  transient traverse traversal triage triggered troubleshoot troubleshooting typed typings unblock unblocked uncaught uncommitted typecheck typechecking codegen fixme kanban mockup navbar openapi squash suspense swagger wireframe undone unhandled unify unlock unmerged unpack unreadable unstable unstaged unwrap upsert validator validating versioning whitelist
  blacklist workspace wrapping zipped alignment aligned approver assumption assumptions backlogs brainstorming clarification commitment compromise consensus constraint constraints decisive delegate delegated delegation delegating deliverables disagreement
  estimation expectation expectations facilitate finalize finalized fourth fifth sixth ground-truth hands-on incomplete kickoff leftover milestone motivate nitpick objection obsolete overview paraphrase pitfall postpone postponed preferable preferably proactive
  proactively promptly prompting pushback ranking recommended regress rejecting relevance remediation resolved retrospective retro roadmaps scoring screenshots severity-based signoff simplification stakeholders summarised summarizing takeaway takeaways tentative
  thoughtful throughput tradeoff unanswered unexpectedly unify unresolved verified verifies verifying waiting walkthroughs wrap-up
  compact compacted consent login logout signin prompt prompts
  he she him her his hers they them their theirs we me i we're i'm i'll i've i'd you're you've you'll they're that's there's here's let's what's who whom whose wouldn't shouldn't aren't weren't won't it'll nor
  am hers one's per se via vis ie aka asap fyi btw imo tbh lgtm wip tbd eta diy faq rfc sla kpi okr mvp poc qa ba po pm sm hr ceo cto cc bcc ps nb am pm
`);

/** Tên công nghệ và chữ viết tắt ai cũng dùng: viết hoa giữa câu vẫn không phải tên riêng cần che. */
export const TECH_NAMES: ReadonlySet<string> = words(`
  ai api apis ui ux url urls uri db sql json html css scss js ts tsx jsx xml yaml csv pdf svg png jpg http https ws sse rest crud orm dto dom cdn dns ssh ssl tls tcp ip vpn lan nat cors csrf xss jwt sso oauth oidc rbac acl ddd tdd bdd solid dry kiss yagni e2e ci cd
  pr prs mr mrs ac acs adr adrs us wsl wsl2 os ios macos linux ubuntu debian windows android mac cpu gpu ram ssd io id ids uuid utc iso ttl lru fifo ide cli gui sdk npm npx pnpm yarn bun deno node nodejs nextjs next react reactjs vue vuejs nuxt angular svelte
  astro remix vite vitest jest mocha playwright cypress puppeteer selenium storybook webpack rollup esbuild turbopack turborepo eslint prettier biome babel tsc typescript javascript python java kotlin swift golang rust ruby php scala csharp dotnet django flask
  fastapi spring springboot rails laravel express hono nestjs prisma drizzle typeorm sequelize mongoose hibernate jpa postgres postgresql mysql mariadb sqlite mongodb redis elasticsearch kafka rabbitmq graphql grpc protobuf trpc zod tailwind bootstrap shadcn
  radix mui antd figma sketch git github gitlab bitbucket jira confluence slack discord notion linear trello teams outlook gmail google microsoft apple amazon aws azure gcp vercel netlify cloudflare heroku docker kubernetes k8s helm terraform ansible nginx apache
  gradle maven junit mockito pytest chrome chromium firefox safari edge electron flutter openai anthropic claude opus sonnet haiku gpt chatgpt gemini llama copilot cursor codex litellm mcp llm llms rag embedding markdown readme todo changelog dockerfile makefile
  bash zsh powershell cmd excel word powerpoint vscode intellij webstorm vim emacs tmux homebrew brew apt pip conda poetry uv cargo sentry grafana prometheus datadog opentelemetry otel lighthouse axe wcag aria i18n l10n a11y regex cron webhook websocket
  localhost unicode utf ascii base64 sha md5 hmac tanstack redux zustand mobx rxjs axios lodash dayjs jquery three d3 chartjs recharts sqlalchemy alembic celery supabase firebase stripe twilio sendgrid ok md env
`);

/** Viết tắt hay gõ trong chat tiếng Việt. `mk` không có ở đây vì hay là "mật khẩu". */
const VIETNAMESE_CHAT = words("ko kg kh khg hok hong ntn nt vs vx dc đc đk dk bt bth ck cx cg cug cung đg dg j gi z zậy zay r rùi trc tr trg nhg nhưg nch lm mn mng mik mk mjh bn b ae ace sp cv cty nv ql kq kqua gd qd sd ngta oke oki okie oki uhm uh um ừm hmm haha hihi hehe huhu nha nhe nhé ạ dạ á à ơi ôi ui oa thks tks tk");

const RIMES = words(`
  a ac ach ai am an ang anh ao ap at au ay e ec ech em en eng enh eo ep et eu i ia ich iec iem ien ieng iep iet ieu im in inh ip it iu
  o oa oac oach oai oam oan oang oanh oao oap oat oay oc oe oen oeo oet oi om on ong oong op ot
  u ua uan uang uat uay uc ue uech uenh ui um un ung uo uoc uoi uom uon uong uop uot uou up ut uu uy uya uych uyen uyet uyn uynh uyt uyu y yem yen yet yeu
`);
const ONSET = /^(?:ngh|ng|nh|gh|gi|kh|ph|qu|th|tr|ch|[bcdghklmnrstvx])?/;

/** Bỏ dấu và viết thường, giữ nguyên số ký tự để vị trí trong hai chuỗi khớp nhau. Đầu vào đã qua NFKC. */
export function fold(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (c < "\u0080") out += c.toLowerCase();
    else if (/\p{Script=Latin}/u.test(c)) out += c === "đ" || c === "Đ" ? "d" : (c.normalize("NFD")[0] ?? c).toLowerCase();
    else out += c;
  }
  return out;
}

/** Một âm tiết tiếng Việt, có dấu hay không. Tên thương hiệu và mật khẩu ghép nhiều âm tiết (`hoahongxanh`) không khớp. */
export function isVietnameseSyllable(word: string): boolean {
  const w = fold(word);
  if (w.length > 7 || !/^[a-z]+$/.test(w)) return false;
  const onset = ONSET.exec(w)?.[0] ?? "";
  if (RIMES.has(w.slice(onset.length))) return true;
  // "gì", "gìn": chữ `i` vừa là của phụ âm đầu vừa là vần; "quốc": `u` vừa thuộc `qu`.
  return (onset === "gi" && RIMES.has(w.slice(1))) || (onset === "" && RIMES.has(w));
}

const inLists = (w: string): boolean => ENGLISH.has(w) || TECH_NAMES.has(w) || ERROR_WORDS.has(w) || KNOWN_PROGRAMS.has(w) || VIETNAMESE_CHAT.has(w);

/** Từ tiếng Anh, tính cả đuôi thường gặp. */
export function isCommonWord(word: string): boolean {
  const w = word.toLowerCase().replaceAll("’", "'");
  if (inLists(w)) return true;
  const base = w.replace(/'s$/, "");
  if (base !== w && inLists(base)) return true;
  if (base.length < 5) return base.endsWith("s") && inLists(base.slice(0, -1));
  for (const [suffix, adds] of SUFFIXES) {
    if (!base.endsWith(suffix)) continue;
    const stem = base.slice(0, -suffix.length);
    if (stem.length < 3) continue;
    if (adds.some((a) => inLists(stem + a))) return true;
    if (suffix !== "s" && /([b-df-hj-np-tv-z])\1$/.test(stem) && inLists(stem.slice(0, -1))) return true;
  }
  return false;
}
const SUFFIXES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["ies", ["y"]],
  ["ied", ["y"]],
  ["s", [""]],
  ["es", [""]],
  ["ed", ["", "e"]],
  ["ing", ["", "e"]],
  ["er", ["", "e"]],
  ["ers", ["", "e"]],
  ["ly", [""]],
  ["ness", [""]],
  ["able", ["", "e"]],
];

export const isKnownWord = (word: string): boolean => isVietnameseSyllable(word) || isCommonWord(word);
