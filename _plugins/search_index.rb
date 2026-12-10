# Writes _site/search.json, the index the /search/ page searches.
#
# It runs after the site is written, so it indexes every rendered page as it
# actually appears: blog posts, publications, events, people and other pages.
# Press mentions that link out (they have no page here) are added from
# site.data['outputs'], built by outputs_generator.rb.
#
# Each entry: type, title, url, external, date, snippet, text (the page's main
# content as plain text, cut to TEXT_LIMIT characters).

require 'json'
require 'cgi'

module LibraryFuturesSearch
  TEXT_LIMIT = 1500
  SKIP = %w[/search/ /404.html /redirectme/].freeze

  module_function

  def type_for(url)
    case url
    when %r{\A/post/} then 'Blog post'
    when %r{\A/publications/.} then 'Publication'
    when %r{\A/events/.} then 'Event'
    when %r{\A/people/.} then 'Person'
    else 'Page'
    end
  end

  def plain(html)
    text = html.gsub(%r{<(script|style|nav|svg|form|template)\b.*?</\1>}mi, ' ')
               .gsub(/<[^>]+>/, ' ')
    CGI.unescapeHTML(text).gsub(/\s+/, ' ').strip
  end

  def entry(page)
    url = page.url.to_s
    html = page.output.to_s
    return nil unless page.output_ext == '.html'
    return nil if SKIP.include?(url) || html.include?('http-equiv="refresh"')
    main = html[%r{<main\b.*?</main>}m]
    return nil unless main

    h1 = main[%r{<h1\b[^>]*>(.*?)</h1>}m, 1]
    title = plain(h1.to_s)
    title = plain(html[%r{<title>(.*?)</title>}m, 1].to_s) if title.empty?
    return nil if title.empty?

    text = plain(main)
    description = html[/<meta name="description" content="([^"]*)"/, 1]
    description = CGI.unescapeHTML(description.to_s).strip
    {
      'type' => type_for(url),
      'title' => title,
      'url' => url,
      'external' => false,
      'date' => (page.data['date'] || page.data['publication_date'] || page.data['start_date']).to_s[0, 10],
      'snippet' => (description.empty? ? text[0, 220] : description[0, 220]),
      'text' => text[0, TEXT_LIMIT]
    }
  end
end

Jekyll::Hooks.register :site, :post_write do |site|
  items = site.pages.filter_map { |page| LibraryFuturesSearch.entry(page) }

  (site.data['outputs'] || []).each do |o|
    next unless o['kind'] == 'Press' && o['external']
    items << {
      'type' => 'Press',
      'title' => o['title'],
      'url' => o['url'],
      'external' => true,
      'date' => o['date'].to_s[0, 10],
      'outlet' => o['outlet'],
      'snippet' => o['description'].to_s[0, 220],
      'text' => [o['outlet'], o['description'], Array(o['topics']).join(' ')].compact.join(' ')
    }
  end

  # Use the publication date and summary from the outputs list where a page has one
  by_url = (site.data['outputs'] || []).to_h { |o| [o['url'], o] }
  items.each do |i|
    o = by_url[i['url']] or next
    i['date'] = o['date'].to_s[0, 10] if i['date'].empty?
    i['snippet'] = o['description'].to_s[0, 220] unless o['description'].to_s.strip.empty?
  end

  File.write(File.join(site.dest, 'search.json'), JSON.generate(items.uniq { |i| i['url'] }))
end
