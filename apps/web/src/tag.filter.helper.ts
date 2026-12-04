import type { TCard } from "@flashcards/cards";

/** The Learner's chosen Domain tag and Topic tag; "" means all. */
export type TTagFilter = { domain: string; topic: string };

export const anyTags: TTagFilter = { domain: "", topic: "" };

function sortedUnique(values: string[]): string[] {
  return [...new Set(values)].sort();
}

/** Each select's options, each tag once and sorted, and `chosen` with a domain or topic that is no longer an option set back to "". The topics are those of the Cards with the chosen domain, or of all Cards. */
export function tagOptions(
  cards: TCard[],
  chosen: TTagFilter,
): { domains: string[]; topics: string[]; filter: TTagFilter } {
  const domains = sortedUnique(cards.flatMap((card) => card.tags.domain));
  // The domain is cleaned first: the topics depend on it.
  const domain = domains.includes(chosen.domain) ? chosen.domain : "";
  const topics = sortedUnique(
    cards
      .filter((card) => domain === "" || card.tags.domain.includes(domain))
      .flatMap((card) => card.tags.topic),
  );
  const topic = topics.includes(chosen.topic) ? chosen.topic : "";
  return { domains, topics, filter: { domain, topic } };
}

/** Whether the Card has the filter's domain among its Domain tags and its topic among its Topic tags; "" matches any. */
export function hasTags(card: TCard, filter: TTagFilter): boolean {
  return (
    (filter.domain === "" || card.tags.domain.includes(filter.domain)) &&
    (filter.topic === "" || card.tags.topic.includes(filter.topic))
  );
}
