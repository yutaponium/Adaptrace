import { DEFAULT_BACKLOG, DEFAULT_BUNDLE } from "./shared";

export const USAGE = `Usage: adaptrace <command> [options]

Commands:
  init [bundle]       Create a bundle (index.md, log.md, a folder per type); never overwrites
  validate [bundle]   Check OKF conformance and dependencies (default bundle: ${DEFAULT_BUNDLE}),
                      and dates: documents without generated, content changed without a
                      new generated or verified (by content_sha256, the hash of the
                      content Adaptrace last wrote or recorded; a document without it is
                      not checked, and is reported); --strict also checks the
                      recommended keys of each type and the agreement of the last
                      decision about a change request, and fails on warnings
  migrate [bundle]    Bring a bundle to the data format of this version (ADR-082, ADR-085):
                      the first time, dates from git, the hash where git shows no change
                      since the record, and adaptrace.yml (outside git, --no-git); each
                      time, content_sha256 from the sha256 an earlier version wrote in the
                      newest record or request, where the content matches it; then it
                      lists what needs a person; the next run moves format 2 to 3
                      (shows the plan; --write applies).
                      In a migrated bundle: migrate <document>... --by <you>: add the hash
                      on your word that the content is as recorded; migrate <document>
                      --reviewed: you reviewed it whole: its records are made anew (review
                      requests, the legacy timestamp and records without by or a readable
                      at go) and the content is recorded; migrate <document>... --stamp
                      --by <you>: a change of the content without a record is recorded as it
                      is, without a review
  graph [bundle]      Print the dependency graph
  impact <document>   List documents to review when <document> changes
  assess <document>   Show what changed for each direct dependent of <document>;
                      with --llm, judge whether each needs an update and propose one
  extract <meeting>   Draft decisions, tasks, requirements and risks from meeting notes
                      with --llm (shows them; --write creates the new files)
  estimate [<document>...]
                      What changing the documents would reach: tasks, owners, finished
                      work to reopen, milestones at risk; with --llm, size and effort.
                      Without documents, from what --request names in changes
  stale [bundle]      List documents with a dependency changed, retired or replaced since
                      they were last reviewed, whose files (resource,
                      sources) changed, are missing or have no sha256 recorded, rewritten
                      by Adaptrace with a review request left (review_requested), or past
                      stale_after
  health [bundle]     Suggestions to tidy the dependencies: documents still worked on
                      that depend on retired ones, dependencies already reached through others, and
                      documents with no dependency to or from a live one; those a person
                      kept (health_kept) are shown apart, with the reason
  unrecorded [bundle] List files no document names in resource or sources[].resource:
                      in the workspace (--root), without what .gitignore,
                      unrecorded_exclude in adaptrace.yml, hidden names, node_modules and
                      other bundles leave out; writes nothing
  progress <request>  For a change request, which documents it reaches are reviewed, can
                      be reviewed now, or wait for others upstream; exits 1 until all are
                      (0 when no document depends on it yet)
  sync [bundle]       Convert Tasks to and from Backlog.md (shows the plan; --write applies)
  board [bundle]      Show Tasks as a kanban board, grouped by work_state
  meeting <request>...
                      Prepare the meeting that settles change requests: participants, agenda
                      and a Meeting draft (--write creates it at meetings/<date>-<name>.md, with
                      --date and --name); with --llm, the points to
                      decide and an invitation. --audience internal (default) | customer
  conflicts [bundle]  Change requests not yet decided whose changes reach the same documents
                      (they name what they change in changes); with --llm, whether each
                      pair conflicts, duplicates, is compatible or is unclear
  coverage [bundle]   For each Requirement, the live documents that satisfy it and whether
                      the Tasks and Milestones among them are done (uncovered, open,
                      covered); with --milestone, only its scope: what it waits for
                      through depends_on and blocks, followed on through its work, and
                      what that work satisfies
  list [bundle]       A table of documents (a register or a log): --type, --work-state,
                      --decision-state, --status filter; --columns picks the frontmatter
                      keys; retired ones are left out unless --status is given
  show <document>     One document: its content, its dependencies, its phase, and what may
                      be done to it
  today [bundle]      Today's date in adaptrace.yml's timezone, or in --timezone (ADR-114);
                      refused when neither gives one
  info [bundle]       What a skill checks first, writing nothing (ADR-115): the version and
                      its features, the bundle, whether it is migrated, its timezone and
                      today's date, and directories with adaptrace.yml up to two levels down
  log [bundle]        Add a line to log.md under today's heading with --label and --message
                      (ADR-116): the CLI places the heading and the line (shows it; --write
                      writes it; a line already there is not written again)
  config [bundle]     Set the timezone of adaptrace.yml with --set timezone=<name>, or remove
                      it with --unset timezone (ADR-118): the line is replaced, never added
                      twice (shows the diff; --write writes it)
  body <document>     Print the body of a document, with no frontmatter (ADR-119); --write
                      writes it to <document>.body beside it, for --body-file, never over one
                      already there
  index <document>... Add a link to each document to the index.md of its directory, with
                      its title (ADR-120): at the end of the list, once; a new index.md
                      gets --heading (or the name of an init directory) and a link from
                      its parent's; --remove <path> removes the links to a path (shows the
                      diff; --write writes it)
  new <path>          Draft a new document with --type, --title and --set key=value: shows
                      it, its issues and the recommended keys of its type it lacks;
                      --write creates it (not when it would have errors); --finalize
                      makes it finalized in the same write
  supersede <old> <new>
                      Always refused: a document replaces another when its supersedes is
                      finalized (finalize); tells what to do instead
  stamp <document>... Record that the content was changed, with no review (generated);
                      content_sha256 becomes the hash of the content as it is now;
                      modified too (shows the changes; --write applies them). A document
                      written by hand (no content_sha256) gives its first version to the
                      dependents with no entry for it. To record a review, a wording fix
                      included, use review
  set <document>      Change frontmatter keys other than the dependency keys and the records
                      with --set key=value and --unset key: generated when title or sources
                      change, modified only for other keys (shows the change; --write
                      applies it)
  link <document>     Change the dependencies of <document> with --add and --remove
                      (key=/path): a new dependency gets a review request, or, with
                      --reviewed, a review (verified); removing alone is an edit
                      (modified only); with --meaning-changed, the change changed
                      its meaning (generated); a draft gets generated (shows the
                      change; --write applies it)
  review <document>   Record the review of <document>: verified (a body edited by hand
                      counts as a wording fix where it has content_sha256), or
                      generated with --meaning-changed; a title, dependency or sources
                      changed without a record is refused;
                      settles its review requests (--because picks them;
                      --keep-requests settles none) and, with --files, records the
                      SHA-256 of its files (shows the change; --write applies it)
  decide <document>   Record what was decided about a change request with --decision-state:
                      an entry is added to decisions, with the content it was decided
                      on, and the earlier ones stay; --agreed-by, --agreed-at and
                      --basis tell the agreement (shows the change; --write applies it).
                      The entry holds resource and its SHA-256 too: a file that is
                      not as recorded is refused (review --files first). The files
                      of sources are not looked at
  finalize <document> Make a draft of a kind that is finalized (Decision, Meeting and the
                      other record_types) fixed: its content does not change after. What
                      it supersedes is retired and what it amends is amended by the same
                      write, and the old documents get a copy of that. A Decision and an
                      Approval need --decision-state; one that is rejected is fixed too,
                      and changes no other document. --agreed-by, --agreed-at and --basis
                      tell the agreement. Refused while the document is in stale, but for
                      its review date (shows what it does to the other documents and the
                      changes; --write applies them)
  revoke <document>   Take back a finalize done by mistake, with --reason: what the
                      document replaced and amended is as it was before, and the
                      record of the finalize stays. Refused while another document
                      replaces or amends it: revoke that one first (shows what it does
                      to the other documents and the changes; --write applies them)
  mcp [bundle]        Run an MCP server over stdio for AI agents (read and propose only)

Options:
  --format <format>   validate, impact, assess, extract, stale, health, unrecorded, sync,
                      migrate, new, supersede, stamp, set, link, review, decide, finalize,
                      revoke, today, info,
                      log, config, body, index, show:
                      text | json (default text)
                      graph: mermaid | json (default mermaid)
                      board, estimate, progress: text | markdown | json (default text)
                      list: text | markdown | csv | json (default text)
                      conflicts, meeting, coverage: text | markdown | json (default text)
  --root <dir>        unrecorded: the root of the files to list (default the bundle's
                      parent when it holds .git and the bundle does not, else the bundle)
  --backlog <dir>     sync, board, estimate, stale, coverage, mcp: the Backlog.md directory
                      (default ${DEFAULT_BACKLOG})
  --direction <dir>   sync: both | import | export (default both)
  --write             sync, log, config: write the changes instead of only showing them
                      extract, meeting, new: create the drafted files
                      migrate: write the documents and adaptrace.yml
                      body: write the body to <document>.body
                      index: write the index.md files
                      stamp, set, link, review, decide, finalize, revoke,
                      health --keep: write the changes
  --add <key=/path>   link: a dependency to add (depends_on, derived_from, satisfies,
                      blocks, changes, and supersedes and amends in a draft to be
                      finalized); can be given more than once
  --remove <key=/path>
                      link: a dependency to remove; can be given more than once
                      index: a path (tasks/x.md) whose links to remove from the index.md
                      of its directory; can be given more than once
  --dedupe <key=/path>
                      link: a dependency written twice or more under the key, to leave
                      once (the first): only modified is written (ADR-113)
  --reviewed          link: the person judged that the body still holds under the new
                      dependencies: verified instead of a review request
                      migrate: the person reviewed the named document whole
  --because <doc>     review: only the requests because of this document (default all)
  --meaning-changed   review, migrate --reviewed: the review changed the meaning of the
                      body: generated, not verified
                      link: removing alone, or with --reviewed, changed the meaning:
                      generated, so its dependents are to be reviewed
  --no-git            migrate: migrate a bundle outside git without dates and hashes
                      from git
  --keep-requests     review, migrate --reviewed: a wording fix while the review requests
                      wait for their review: verified, and no request is settled (migrate:
                      generated where the title, a dependency or sources was changed by
                      hand, or the records are made anew)
  --stamp             migrate: record the change of the named documents (generated), which
                      nobody reviewed
  --expect-sha256 <hex>
                      review, stamp, decide, finalize, revoke: write only if what the record is planned from (the
                      documents, those their dependency keys name, the --basis given,
                      the file of resource for finalize, and the other files written) is as the preview read it, which --format json tells
                      as readSha256; otherwise refuse it (changed-after-read). Not
                      with --body-file or --files
  --files             review: the files named in resource and sources were reviewed too:
                      record their SHA-256 (with a new one for resource, a file of
                      sources that cannot be read is told as unread, not refused);
                      new: record the SHA-256 of those files as they
                      are now
  --ack <doc>         link, review, migrate --reviewed: a
                      dependency that changed after the document, whose change the person
                      reviewed too; without it, a record that would count as a review of
                      such a change is refused
  --resolve <side>    sync: settle conflicts with adaptrace | backlog; or <task>=<side> for
                      one linked task (a bundle path or a Backlog.md id), one side per task
  --strict            validate: also report the recommended keys of each type that live
                      documents (not drafts or retired) lack, and the agreement the last
                      decision about a change request lacks, and exit 1 on any
                      warning, not only on errors (except broken links in log.md,
                      an occurred_at that is missing or has only a date, and
                      unknown-hash-method, a content_sha256 a later version wrote; a document
                      nothing checks then fails as missing-content-hash)
  --references        graph: include body links as untyped edges
  --link-base <url>   board, estimate, progress, list, conflicts, meeting, coverage --format markdown: link titles to <url> + path
  --request <doc>     estimate: the change request, given to the LLM as the reason; without
                      documents, the change starts from what it names in changes
  --type <type>       coverage: the type of the requirements (default Requirement)
                      list: only documents of this type (exact match)
                      new: the type of the new document
  --set <key=value>   new: a frontmatter key; a key given more than once becomes a list;
                      key=null records that there is none (no basis: derived_from=null);
                      sources=<value> adds a source with that title (a file to
                      track is resource=<path>)
                      set: a key to write, read as for new, but sources=<value> replaces
                      the list, keeping a source there with the same title as it is;
                      can be given more than once
                      config: timezone=<name>, the IANA name of the time zone
  --unset <key>       set: a key to remove; can be given more than once
                      config: timezone, to remove it from adaptrace.yml
  --keep <spec>       health: record that a person keeps a suggestion, in the document it
                      is about: <document>:<code>, with =<key>:<target> for a dependency
                      (tasks/a.md:redundant-dependency=depends_on:/tasks/c.md); needs
                      --reason and --by; shows the change, --write applies it (ADR-106)
  --unkeep <spec>     health: remove such a record; --by, --write as for --keep
  --reason <text>     revoke: why the finalize is taken back, in one line (needed)
                      health --keep: why the suggestion is kept
  --label <word>      log: the label of the line, one word of letters (Creation, Update ...)
  --message <text>    log: the line's text, one line
  --heading <text>    index: the heading of the one new index.md of the run, in place of
                      the name of an init directory; needed for any other directory
  --body-file <file>  new: the body ('-' reads stdin; default a heading with the title); <path>.body
                      beside the new document is removed once it is written. review, stamp:
                      the new body of one document, written with its record (ADR-111); for
                      stamp, a new body of a document with no content_sha256 gives the
                      dependents no first version
  --milestone <doc>   coverage: only the requirements and work in the scope of this Milestone
  --done <states>     estimate, stale, board, coverage: comma-separated work_state values that
                      mean done, in any case, in place of done, closed, implemented.
                      For Tasks, when config.yml in --backlog lists statuses, the last one
                      is added (as sync writes it and as named) and the ones before it
                      are taken out, with --done too (not when the last converts to
                      nothing)
                      (default done,closed,implemented)
  --work-state <state>
                      list: only documents with this work_state
  --decision-state <state>
                      list: only documents with this decision_state
                      decide: what was decided (approved, rejected, deferred, or a value of
                      decision_states in adaptrace.yml) (needed)
                      finalize, of a Decision or an Approval: accepted, approved, rejected,
                      or a value of decision_states that means one of them (needed)
  --finalize          new: finalize the document as it is made (minutes, a decision made
                      already), with --by and what finalize takes: --decision-state,
                      --agreed-by, --agreed-at, --basis; not with supersedes or amends.
                      The SHA-256 of its local files is recorded without --files
  --agreed-by <name>  decide, finalize: who decided or agreed
  --agreed-at <when>  decide, finalize: when: a day, or a date and time with a UTC offset
  --basis <document>  decide, finalize: the document that shows it, such as the minutes
  --status <status>   list: only documents with this status (draft | stable | deprecated)
  --columns <keys>    list: comma-separated frontmatter keys ("generated.by" reads a nested
                      key; "updated" is the last update) (default
                      type,work_state,decision_state,owner,due,updated)
  --sort <key>        list: sort by this column (numbers as numbers, empty values last)
  --audience <who>    meeting: internal (the team, first) | customer (with the customer)
  --settled <states>  conflicts: comma-separated decision_state values that mean a request is
                      decided, in any case (default those that mean approved, rejected or
                      deferred)
  --order <order>     impact, estimate: depth (nearest first) | review (upstream first, so
                      each document is reviewed once, after what it depends on) (default depth)
  --title <title>     init: the title in index.md (default: the current directory's name)
                      new: the title of the new document
                      meeting: the title of the Meeting draft, such as the meeting's name
  --date <day>        meeting: the day the meeting is planned for (needed with --write)
  --name <name>       meeting: the meeting's name in the path, lowercase letters, digits and '-'
                      (needed with --write); a change of day or name is a new draft, and
                      the old one is cancelled
  --llm <command>     assess, extract, estimate, conflicts, meeting: a command that reads a prompt on
                      stdin and prints a JSON answer (default: $ADAPTRACE_LLM). Nothing is
                      written without --write (extract and meeting), nor drafts
                      that would have errors
  --all               assess: also dependents that are not older than <document>
  --by <actor>        extract, meeting, new: by of created, modified and generated
                      (default adaptrace/<version>)
                      assess: by of modified, and of generated or verified (needed with
                      --llm)
                      stamp, set, link, review, decide, finalize, revoke: by of the record and
                      of modified
                      (needed)
                      migrate: by of modified (default adaptrace/<version>); with documents,
                      who checked or reviewed them (needed)
                      health --keep, --unkeep: who decided, by of the record and of
                      modified (needed)
  --at <datetime>     new: at of created, modified and generated, with a UTC offset
                      (default now, in adaptrace.yml's timezone or UTC)
                      stamp, set, link, review, decide, finalize, revoke, migrate, health --keep: at of
                      the record and of modified (default now, in adaptrace.yml's timezone or UTC)
  --created-at <datetime>
                      new: at of created, when made before the content was last changed
                      (not later than --at; default --at)
  --created-by <actor>
                      new: by of created (default --by)
  --timezone <name>   today, log: the IANA name of the time zone, such as Asia/Tokyo, in place of
                      adaptrace.yml's timezone
                      info: the time zone of today when adaptrace.yml has none
  --jobs <n>          assess, estimate, conflicts, meeting: LLM calls at a time (default 4; 1 runs
                      them one by one)
  --timeout <sec>     assess, extract, estimate, conflicts, meeting: time limit for each --llm call
                      (default 300)
  --bundle <dir>      The bundle directory (default ${DEFAULT_BUNDLE}). For
                      validate, graph, stale, health, unrecorded and migrate it can also be
                      given as [bundle]
  -h, --help          Show this help
  -v, --version       Show the version`;
