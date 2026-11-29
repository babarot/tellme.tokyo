// A remark/rehype plugin with options per language: perLang(plugin, { ja, en })
// is one plugin that runs `plugin` with the options of the file's language
// (langOfFile). A language left out does not run the plugin at all.
import { LANGS, langOfFile, type Lang } from './i18n';

type Transformer = (tree: any, file: any, next?: any) => any;

export function perLang<O>(plugin: (this: any, options: O) => Transformer | void, options: Partial<Record<Lang, O>>) {
  return function (this: any) {
    const transformers = new Map<Lang, Transformer>();
    for (const lang of LANGS) {
      const given = options[lang];
      if (given === undefined) continue;
      const transformer = plugin.call(this, given);
      if (transformer) transformers.set(lang, transformer);
    }
    return (tree: any, file: any) => transformers.get(langOfFile(file.path))?.(tree, file);
  };
}
