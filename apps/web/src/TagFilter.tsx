import type { TCard } from "@flashcards/cards";
import { useText } from "./language.context";
import { Select } from "./Select";
import { tagOptions, type TTagFilter } from "./tag.filter.helper";

/** The Domain and Topic selects, as two fields for the parent's grid. `filter` is the choice as stored; the selects show it cleaned by tagOptions, and a change passes on the new choice with a Topic the domain lacks already cleared. */
export function TagFilter(props: {
  cards: TCard[];
  filter: TTagFilter;
  onFilter: (filter: TTagFilter) => void;
}) {
  const text = useText();
  const { domains, topics, filter } = tagOptions(props.cards, props.filter);

  return (
    <>
      <label className="field">
        {text.domain}
        <Select
          value={filter.domain}
          onChange={(event) =>
            props.onFilter(
              tagOptions(props.cards, { domain: event.target.value, topic: filter.topic }).filter,
            )
          }
        >
          <option value="">{text.allDomains}</option>
          {domains.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </Select>
      </label>
      <label className="field">
        {text.topic}
        <Select
          value={filter.topic}
          onChange={(event) => props.onFilter({ ...filter, topic: event.target.value })}
        >
          <option value="">{text.allTopics}</option>
          {topics.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </Select>
      </label>
    </>
  );
}
