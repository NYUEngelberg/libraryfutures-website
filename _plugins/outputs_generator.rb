# Builds the lists behind the filterable list pages (_includes/filter-list.html):
#
#   site.data['output_lists']['blog-post']   -> /blog/
#   site.data['output_lists']['publication'] -> /publications/
#   site.data['output_lists']['press']       -> /press/
#   site.data['output_lists']['event']       -> /events/ (type, year, speaker)
#
# Each list has `items` (newest first) and the options for its filters, with
# how many items each would show: topics, years, authors, outlets, formats.
# site.data['outputs'] keeps every item in one list (used by the search index).
#
# Each item has: kind, title, date, description, url, external, outlet,
# format, authors (display names) and topics (the Contentful `tag` field).
#
# - Publications link out to Pressbooks when the entry's button URL, or a link
#   in its introduction or body, points to pubs.libraryfutures.net. Otherwise
#   they link to their page on this site.
# - Blog posts whose publication type is "In the News" are press mentions and
#   link to the article (external_url) when one is set.

module Jekyll
  class OutputsGenerator < Generator
    safe true
    priority :low

    PRESSBOOKS = %r{https?://pubs\.libraryfutures\.net/(?:[^\s"'<>)\]]*[^\s"'<>)\].,;:!?])?}

    def generate(site)
      lf = site.data.dig('contentful', 'lf') || {}
      items = []

      (lf['news'] || []).each do |post|
        next if blank?(post['title'])
        press = post['publication_type'] == 'In the News'
        external = press && !blank?(post['external_url'])
        next if blank?(post['pretty_url']) && !external
        items << item(
          kind: press ? 'Press' : 'Blog post',
          entry: post,
          url: external ? post['external_url'] : "/post/#{post['pretty_url']}/",
          external: external,
          outlet: press ? post['publication'] : nil,
          format: nil
        )
      end

      (lf['product'] || []).each do |pub|
        next if blank?(pub['pretty_url']) || blank?(pub['title'])
        link = pressbooks_link(pub)
        items << item(
          kind: 'Publication',
          entry: pub,
          url: link || "/publications/#{pub['pretty_url']}/",
          external: !link.nil?,
          outlet: nil,
          format: pub['type']
        )
      end

      # Events: type in `format`, Named speakers in `authors`
      (lf['event'] || []).each do |event|
        next if blank?(event['title'])
        external = !blank?(event['external_url'])
        next if blank?(event['pretty_url']) && !external
        items << item(
          kind: 'Event',
          entry: event,
          url: external ? event['external_url'] : "/events/#{event['pretty_url']}/",
          external: external,
          outlet: nil,
          format: event['event_type'],
          names: name_list(event['named_speakers']),
          date: event['event_start'],
          image: event['featured_image']
        )
      end

      items.sort_by! { |i| i['date'].to_s }.reverse!
      site.data['outputs'] = items
      site.data['output_lists'] = items.group_by { |i| Utils.slugify(i['kind']) }
                                       .transform_values { |list| options(list) }
    end

    private

    def item(kind:, entry:, url:, external:, outlet:, format:, names: nil, date: nil, image: nil)
      names = (names || authors(entry)).uniq { |n| Utils.slugify(n) }
      topics = Array(entry['tag']).compact
      {
        # space-separated slugs for the page's filter script
        'topic_slugs' => topics.map { |t| Utils.slugify(t) }.join(' '),
        'author_slugs' => names.map { |a| Utils.slugify(a) }.join(' '),
        'kind' => kind,
        'title' => entry['title'].to_s.strip,
        'date' => (date || entry['publication_date']).to_s[0, 10],
        'description' => entry['short_description'].to_s.strip,
        'url' => url,
        'external' => external,
        'outlet' => blank?(outlet) ? nil : outlet,
        'format' => blank?(format) ? nil : format,
        'authors' => names,
        'topics' => topics,
        'image' => image.is_a?(Hash) ? image : nil
      }
    end

    # Linked People profiles first, then any Named authors (publications,
    # #84). With neither, the free-text author line. Names are split on commas
    # ("Aria Joughin, Jennifer Brandel" -> two names), with Markdown links
    # reduced to their text. Not split on "and", which appears inside names
    # like "Intellectual Property and Information Policy (iPIP) Clinic".
    def authors(entry)
      names = Array(entry['authors']).map { |a| a.is_a?(Hash) ? a['display_name'] : nil }.compact
      names += name_list(entry['named_authors'])
      names = name_list(entry['full_author']) if names.empty?
      names.uniq { |n| Utils.slugify(n) }
    end

    # "Jane Doe, [John Smith](https://...), and Ana Ruiz" -> ["Jane Doe", "John Smith", "Ana Ruiz"].
    # A list with one person per line ("- Jane Doe - Director, Somewhere") keeps
    # just the name from each line.
    def name_list(text)
      plain = text.to_s.gsub(/\[([^\]]+)\]\([^)]*\)/, '\1').strip
      lines = plain.split(/\s*\n\s*/).reject(&:empty?)
      names = if lines.size > 1 || plain.match?(/\A[-*\u2022]/)
                lines.map { |l| l.sub(/\A[-*\u2022]\s*/, '').split(/\s+[-\u2013\u2014]\s+|,/).first }
              else
                plain.split(/\s*[,;]\s*/)
              end
      names.map { |n| n.to_s.strip.sub(/\Aand\s+/i, '').strip }.reject(&:empty?)
    end

    def pressbooks_link(pub)
      return pub['button_url'] if pub['button_url'].to_s.match?(PRESSBOOKS)
      [pub['introduction'], pub['body']].each do |text|
        match = text.to_s.match(PRESSBOOKS) || text.to_json.match(PRESSBOOKS)
        return match[0] if match
      end
      nil
    end

    # The items plus each filter's options, with how many items each would show
    def options(list)
      {
        'items' => list,
        'topics' => counts(list.flat_map { |i| i['topics'] }).sort_by { |o| o['name'].downcase },
        'years' => counts(list.map { |i| i['date'].to_s[0, 4] }.reject(&:empty?)).sort_by { |o| o['name'] }.reverse,
        'authors' => counts_by_slug(list.flat_map { |i| i['authors'] })
                     .sort_by { |o| [o['name'].split.last.to_s.downcase, o['name'].downcase] },
        'outlets' => counts(list.map { |i| i['outlet'] }.compact).sort_by { |o| o['name'].downcase },
        'formats' => counts(list.map { |i| i['format'] }.compact).sort_by { |o| o['name'].downcase }
      }
    end

    def counts(values)
      values.tally.map { |name, count| { 'name' => name, 'count' => count } }
    end

    # Like counts, but names that slugify the same (the filter's value) are one
    # option, shown with the first spelling; each item is counted once.
    def counts_by_slug(values)
      values.group_by { |name| Utils.slugify(name) }.map do |slug, names|
        { 'name' => names.first, 'slug' => slug, 'count' => names.size }
      end
    end

    def blank?(value)
      value.nil? || value.to_s.strip.empty?
    end
  end
end
