// One thing validate tells of a document. Apart from validate, so that the
// checks it calls name it without reading validate (ADR-132).
export type Severity = "error" | "warning";

export interface Issue {
  severity: Severity;
  code: string;
  file: string;
  line?: number;
  // The whole text: what is wrong, then what to do about it.
  message: string;
  // When the message carries advice, the two parts apart: a short line of
  // what is wrong, for a list such as an editor's problems, and what to do.
  // message stays whole, for the text output and for readers before them.
  summary?: string;
  advice?: string;
  // The commands that record the document as it is (ADR-130): review or
  // stamp. Left out when both would refuse it (the bundle is not migrated,
  // its record cannot be read): what to do first is in the advice.
  records?: ("review" | "stamp")[];
}
