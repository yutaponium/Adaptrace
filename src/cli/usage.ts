import { DEFAULT_BACKLOG, DEFAULT_BUNDLE } from "./shared";

export const USAGE = `Usage: adaptrace <command> [options]

Commands:
  init [bundle]       Create a bundle (index.md, log.md, a folder per type); never overwrites
  validate [bundle]   Check OKF conformance and dependencies (default bundle: ${DEFAULT_BUNDLE}),
                      and dates: documents without generated, content changed without a
                      new generated or verified (by the hash in the record; a record
                      without one is not checked, and is reported); --strict also checks the
                      recommended keys of each type and fails on warnings
  migrate [bundle]    Bring a bundle to the data format of this version (ADR-082): dates
                      from git, the hash where git shows no change since the record, and
                      adaptrace.yml; lists what needs a person (shows the plan; --write
                      applies). migrate <document>... --by <you>: add the hash on your word
                      that the content is as recorded; migrate <document> --reviewed: you reviewed it
                      whole: its review requests go and the content is recorded
  migrate-dates [bundle]
                      Once, for a bundle dated by git: write each undated document's last
                      commit date into generated, and created (its first commit) and
                      modified (generated, or a later review) where missing (shows the plan;
                      --write applies)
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
  stale [bundle]      List documents older than what they depend on, whose files (resource,
                      sources) changed, are missing or have no sha256 recorded, rewritten
                      by Adaptrace with a review request left (review_requested), or past
                      stale_after
  health [bundle]     Suggestions to tidy the dependencies: live documents that depend on
                      deprecated ones, dependencies already reached through others, and
                      documents with no dependency to or from a live one
  progress <request>  For a change request, which documents it reaches are reviewed, can
                      be reviewed now, or wait for others upstream; exits 1 until all are
                      (0 when no document depends on it yet)
  sync [bundle]       Convert Tasks to and from Backlog.md (shows the plan; --write applies)
  board [bundle]      Show Tasks as a kanban board, grouped by state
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
  list [bundle]       A table of documents (a register or a log): --type, --state, --status
                      filter; --columns picks the frontmatter keys; deprecated ones are
                      left out unless --status is given
  new <path>          Draft a new document with --type, --title and --set key=value: shows
                      it, its issues and the recommended keys of its type it lacks;
                      --write creates it (not when it would have errors)
  supersede <old> <new>
                      Replace <old> with <new>: <new> supersedes <old> and takes over what
                      it satisfies, depends on and blocks; <old> becomes deprecated; live
                      documents that point at <old> point at <new> (shows the changes;
                      --write applies them, not when they would have errors)
  stamp <document>... Record that the content was changed (generated) or, with --verified,
                      reviewed with no change of meaning, with the hash of the content as it
                      is now; modified too (shows the changes; --write applies them)
  stamp --backfill [bundle]
                      Add the hash of the content to the latest record of each document
                      without one, where git shows the content did not change after it
                      (shows the changes; --write applies them)
  stamp --backfill <document>... --by <actor>
                      The same for the documents named, and also where git cannot tell
                      (not committed, outside git): --by vouches that the content is as the
                      record records (a person, or the agent that just wrote it); only for
                      a document not in HEAD or without a record there, whose record's
                      time is not text in any commit, and not over a change git's check
                      shows
  set <document>      Change frontmatter keys other than the dependency keys and the records
                      with --set key=value and --unset key: generated when title or sources
                      change, modified only for other keys (shows the change; --write
                      applies it)
  link <document>     Change the dependencies of <document> with --add and --remove
                      (key=/path): a new dependency gets a review request, or, with
                      --reviewed, a review (verified); removing alone is recorded with
                      verified; a draft gets generated (shows the change; --write applies it)
  settle <document>   Settle the review requests of <document> (--because picks them):
                      remove their entries and record the review with verified, or with
                      generated with --changed (shows the change; --write applies it)
  review <document>   Record the review of <document>: verified (a body edited by hand
                      counts as a wording fix where the records have a hash), or
                      generated with --meaning-changed; a title, dependency or sources
                      changed without a record, or, in a recorded document, a newest
                      record or request without a hash (stamp --backfill adds it), is
                      refused;
                      settles its review requests (--because picks them) and, with
                      --files, records the SHA-256 of its files (shows the change;
                      --write applies it)
  mcp [bundle]        Run an MCP server over stdio for AI agents (read and propose only)

Options:
  --format <format>   validate, impact, assess, extract, stale, health, sync, migrate,
                      migrate-dates, new, supersede, stamp, set, link, settle, review:
                      text | json
                      (default text)
                      graph: mermaid | json (default mermaid)
                      board, estimate, progress: text | markdown | json (default text)
                      list: text | markdown | csv | json (default text)
                      conflicts, meeting, coverage: text | markdown | json (default text)
  --backlog <dir>     sync, board, estimate, stale, coverage, mcp: the Backlog.md directory
                      (default ${DEFAULT_BACKLOG})
  --direction <dir>   sync: both | import | export (default both)
  --write             sync: write the changes instead of only showing them
                      extract, meeting, new: create the drafted files
                      migrate-dates: write generated, created and modified into the documents
                      migrate: write the documents and adaptrace.yml
                      supersede, stamp, set, link, settle, review: write the changes
  --verified          stamp: add an entry to verified instead of a new generated
  --backfill          stamp: add the hash to the latest record of documents without one
  --add <key=/path>   link: a dependency to add (depends_on, derived_from, satisfies,
                      blocks, changes); can be given more than once
  --remove <key=/path>
                      link: a dependency to remove; can be given more than once
  --reviewed          link: the person judged that the body still holds under the new
                      dependencies: verified instead of a review request
                      migrate: the person reviewed the named document whole
  --because <doc>     settle, review: only the requests because of this document (default
                      all)
  --changed           settle: the review changed the meaning of the body: generated,
                      not verified
  --meaning-changed   review, migrate --reviewed: the review changed the meaning of the
                      body: generated, not verified
  --files             review: the files named in resource and sources were reviewed too:
                      record their SHA-256
  --ack <doc>         stamp --verified, set, link, settle, review, migrate --reviewed: a
                      dependency that changed after the document, whose change the person
                      reviewed too; without it, a record that would count as a review of
                      such a change is refused
  --resolve <side>    sync: settle conflicts with adaptrace | backlog; or <task>=<side> for
                      one linked task (a bundle path or a Backlog.md id), one side per task
  --strict            validate: also report the recommended keys of each type that live
                      documents (not draft or deprecated) lack, and exit 1 on any
                      warning, not only on errors (except broken links in log.md,
                      an occurred_at that is missing or has only a date, and
                      unknown-hash-method, a record a later version wrote; a document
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
  --unset <key>       set: a key to remove; can be given more than once
  --body-file <file>  new: the body ('-' reads stdin; default a heading with the title)
  --milestone <doc>   coverage: only the requirements and work in the scope of this Milestone
  --done <states>     estimate, stale, board, coverage: comma-separated state values that
                      mean done, in any case, in place of done, closed, implemented.
                      For Tasks, when config.yml in --backlog lists statuses, the last one
                      is added (as sync writes it and as named) and the ones before it
                      are taken out, with --done too (not when the last converts to
                      nothing)
                      (default done,closed,implemented)
  --state <state>     list: only documents in this state
  --status <status>   list: only documents with this status (draft | stable | deprecated)
  --columns <keys>    list: comma-separated frontmatter keys ("generated.by" reads a nested
                      key; "updated" is the last update) (default type,state,owner,due,updated)
  --sort <key>        list: sort by this column (numbers as numbers, empty values last)
  --audience <who>    meeting: internal (the team, first) | customer (with the customer)
  --settled <states>  conflicts: comma-separated state values that mean a request is decided,
                      in any case (default approved,accepted,rejected,deferred,implemented,
                      closed,done)
  --order <order>     impact, estimate: depth (nearest first) | review (upstream first, so
                      each document is reviewed once, after what it depends on) (default depth)
  --title <title>     init: the title in index.md (default: the current directory's name)
                      new: the title of the new document
                      meeting: the title of the Meeting draft, such as the meeting's name
  --date <day>        meeting: the day the meeting is planned for (needed with --write)
  --name <name>       meeting: the meeting's name in the path, lowercase letters, digits and '-'
                      (needed with --write); a change of day or name is a new draft that
                      supersedes the old one
  --llm <command>     assess, extract, estimate, conflicts, meeting: a command that reads a prompt on
                      stdin and prints a JSON answer (default: $ADAPTRACE_LLM). Nothing is
                      written without --write (extract and meeting), nor drafts
                      that would have errors
  --all               assess: also dependents that are not older than <document>
  --by <actor>        extract, meeting, new: by of created, modified and generated
                      assess: by of modified, and of generated or verified
                      (default adaptrace/<version>)
                      supersede: by of modified, and generated.by of the new document when
                      it has none
                      stamp: by of the record and of modified (needed, except with
                      --backfill: by of modified, needed with documents)
                      set, link, settle, review: by of the record and of modified (needed)
                      migrate: by of modified (default adaptrace/<version>); with documents,
                      who checked or reviewed them (needed)
  --at <datetime>     supersede: generated.at of the new document and modified.at of each one
                      written, with a UTC offset (default now, in UTC)
                      stamp, set, link, settle, review, migrate: at of the record and of
                      modified (default now, in UTC)
  --jobs <n>          assess, estimate, conflicts, meeting: LLM calls at a time (default 4; 1 runs
                      them one by one)
  --timeout <sec>     assess, extract, estimate, conflicts, meeting: time limit for each --llm call
                      (default 300)
  --bundle <dir>      The bundle directory (default ${DEFAULT_BUNDLE}). For
                      validate, graph, stale, health, migrate, migrate-dates and
                      stamp --backfill it can also be given as [bundle]
  -h, --help          Show this help
  -v, --version       Show the version`;
