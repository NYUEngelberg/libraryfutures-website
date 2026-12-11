#!/bin/bash

# Every branch reads the Contentful environment set in CONTENTFUL_ENV in Vercel
# (master). The staging config uses the Preview API, so the staging site also
# shows drafts; the production config shows published content only.
bundle exec jekyll contentful --config $JEKYLL_CONFIG_FILENAME && bundle exec jekyll build --config $JEKYLL_CONFIG_FILENAME
