import assert from 'node:assert/strict';
import test from 'node:test';
import {
  contentLanguage,
  copy,
  getLanguage,
  htmlLanguage,
  localPath,
  localizedPath,
  preferredHomePath,
  searchResultPath,
  searchLanguageTags,
} from '../src/i18n/index.ts';

test('Gulf site pages have their own routes and preserve the target page on switch', () => {
  assert.equal(localPath('ar'), '/ar/');
  assert.equal(localPath('de', '/experience'), '/de/experience/');
  assert.equal(getLanguage('/ar-gulf/experience/'), 'ar-gulf');
  assert.equal(localizedPath('/ar/experience/', 'ar-gulf'), '/ar-gulf/experience/');
  assert.equal(localizedPath('/ar-gulf/blog/', 'ar'), '/ar/blog/');
  assert.equal(localizedPath('/ar-gulf/recruiter/', 'de'), '/de/recruiter/');
  assert.equal(getLanguage('/ar-eg/blog/'), 'ar-eg');
  assert.equal(localizedPath('/ar-gulf/experience/', 'ar-eg'), '/ar-eg/experience/');
});

test('the bare domain remembers an explicit language choice', () => {
  assert.equal(preferredHomePath('de'), '/de/');
  assert.equal(preferredHomePath('ar'), '/ar/');
  assert.equal(preferredHomePath('ar-gulf'), '/ar-gulf/');
  assert.equal(preferredHomePath('ar-eg'), '/ar-eg/');
  assert.equal(preferredHomePath('en'), undefined);
  assert.equal(preferredHomePath('unknown'), undefined);
  assert.equal(preferredHomePath(null), undefined);
});

test('Gulf interface copy is distinct while article content stays Arabic', () => {
  assert.notEqual(copy['ar-gulf'].blog.intro, copy.ar.blog.intro);
  assert.equal(contentLanguage('ar-gulf'), 'ar');
  assert.notEqual(copy['ar-eg'].blog.intro, copy.ar.blog.intro);
  assert.equal(contentLanguage('ar-eg'), 'ar');
  assert.equal(htmlLanguage('ar-eg'), 'ar-EG');
});

test('search language tags target real countries and keep generic Arabic', () => {
  assert.deepEqual(searchLanguageTags.ar, ['ar']);
  assert.deepEqual(searchLanguageTags['ar-eg'], ['ar-EG']);
  assert.deepEqual(searchLanguageTags['ar-gulf'], [
    'ar-SA',
    'ar-AE',
    'ar-QA',
    'ar-KW',
    'ar-BH',
    'ar-OM',
  ]);
});

test('search keeps regional site pages while Arabic articles use their shared route', () => {
  assert.equal(searchResultPath('/ar/experience/', 'ar-eg', 'experience'), '/ar-eg/experience/');
  assert.equal(searchResultPath('/ar/blog/', 'ar-gulf', 'blog'), '/ar-gulf/blog/');
  assert.equal(searchResultPath('/ar/blog/a-post/', 'ar-eg', 'post'), '/ar/blog/a-post/');
  assert.equal(searchResultPath('/ar/other/', 'ar-eg', 'other'), '/ar/other/');
  assert.equal(searchResultPath('/de/experience/', 'de', 'experience'), '/de/experience/');
});
