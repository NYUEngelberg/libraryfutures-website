# Builds site.data['outputs']: one list of blog posts, publications and press
# mentions from Contentful, in a common shape for the /outputs/ page.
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

      items.sort_by! { |i| i['date'].to_s }.reverse!
      site.data['outputs'] = items

      # Filter options, with how many items each would show
      site.data['output_topics'] = counts(items.flat_map { |i| i['topics'] }).sort_by { |t| t['name'].downcase }
      site.data['output_kinds'] = counts(items.map { |i| i['kind'] })
      site.data['output_years'] = counts(items.map { |i| i['date'].to_s[0, 4] }.reject(&:empty?))
                                  .sort_by { |y| y['name'] }.reverse
      site.data['output_authors'] = counts(items.flat_map { |i| i['authors'] })
                                    .sort_by { |a| [a['name'].split.last.to_s.downcase, a['name'].downcase] }
    end

    private

    def item(kind:, entry:, url:, external:, outlet:, format:)
      names = authors(entry)
      topics = Array(entry['tag']).compact
      {
        # space-separated slugs for the page's filter script
        'topic_slugs' => topics.map { |t| Utils.slugify(t) }.join(' '),
        'author_slugs' => names.map { |a| Utils.slugify(a) }.join(' '),
        'kind' => kind,
        'title' => entry['title'].to_s.strip,
        'date' => entry['publication_date'].to_s[0, 10],
        'description' => entry['short_description'].to_s.strip,
        'url' => url,
        'external' => external,
        'outlet' => blank?(outlet) ? nil : outlet,
        'format' => blank?(format) ? nil : format,
        'authors' => names,
        'topics' => topics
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
      names.uniq
    end

    # "Jane Doe, [John Smith](https://...)" -> ["Jane Doe", "John Smith"]
    def name_list(text)
      text.to_s.gsub(/\[([^\]]+)\]\([^)]*\)/, '\1')
          .split(/\s*[,;\n]\s*/).map(&:strip).reject(&:empty?)
    end

    def pressbooks_link(pub)
      return pub['button_url'] if pub['button_url'].to_s.match?(PRESSBOOKS)
      [pub['introduction'], pub['body']].each do |text|
        match = text.to_s.match(PRESSBOOKS) || text.to_json.match(PRESSBOOKS)
        return match[0] if match
      end
      nil
    end

    def counts(values)
      values.tally.map { |name, count| { 'name' => name, 'count' => count } }
    end

    def blank?(value)
      value.nil? || value.to_s.strip.empty?
    end
  end
end
