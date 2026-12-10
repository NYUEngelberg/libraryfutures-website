#!/bin/bash

# Vercel builds of the staging branch read the Contentful "staging" environment,
# so new content and content-model changes can be previewed there first. Every
# other branch uses CONTENTFUL_ENV as set in Vercel (master for production).
if [ "$VERCEL_GIT_COMMIT_REF" = "staging" ]; then
  export CONTENTFUL_ENV=staging
  echo "Building the staging branch: using the Contentful staging environment"
fi

bundle exec jekyll contentful --config $JEKYLL_CONFIG_FILENAME && bundle exec jekyll build --config $JEKYLL_CONFIG_FILENAME
