import {build} from 'esbuild';
import {copyFile, mkdir} from 'node:fs/promises';
import {bundleOptions} from './bundle-options.js';

// Resources are checked in so opening the Xcode project on a Mac does not
// require a package manager or an internet connection. Rebuild after JS edits.
process.chdir(bundleOptions.absWorkingDir);
await build({...bundleOptions, logLevel:'info'});
await mkdir('WebExtension/Notices', {recursive:true});
await Promise.all([
  copyFile('src/data/showdown-LICENSE.txt','WebExtension/Notices/Showdown.txt'),
  copyFile('src/data/randbats-LICENSE.txt','WebExtension/Notices/Random-Battles.txt'),
  copyFile('Native/Host/Assets.xcassets/AppIcon.appiconset/icon-128.png','WebExtension/icon-128.png'),
]);
