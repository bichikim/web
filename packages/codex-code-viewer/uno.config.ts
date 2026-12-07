import {icons as tablerIcons} from '@iconify-json/tabler'
import {defineConfig, presetIcons, presetWind3} from 'unocss'

const tablerCollection = {
  ...tablerIcons,
  icons: Object.fromEntries(
    Object.entries(tablerIcons.icons).map(([name, icon]) => [
      name,
      {...icon, body: icon.body.replaceAll('stroke-width="2"', 'stroke-width="1.6"')},
    ]),
  ),
}

export default defineConfig({
  preflights: [
    {
      getCSS: () => `
        *, ::before, ::after { box-sizing: border-box; border: 0 solid; }
        .pdf-text-layer ::selection { background: rgb(0 100 255 / 0.25); color: transparent; }
        button, input, select { font: inherit; color: inherit; background: transparent; }
        button, input { appearance: none; }
        button { cursor: pointer; }
        :root {
          color-scheme: light;
          --viewer-background: #ffffff;
          --viewer-surface: #f9f9f9;
          --viewer-foreground: #202020;
          --viewer-muted: #666666;
          --viewer-border: #e5e5e5;
          --viewer-change-added: #16803d;
          --viewer-change-modified: #0169cc;
          --viewer-change-deleted: #cf222e;
          --viewer-hover-alpha: 8%;
          --viewer-pressed-alpha: 12%;
          --viewer-outline-alpha: 2%;
          --viewer-outline-pressed-alpha: 4%;
          --viewer-border-hover-alpha: 20%;
          --viewer-text: var(--color-text-primary, var(--viewer-foreground));
          --viewer-canvas: var(--color-background-primary, var(--viewer-background));
          --viewer-action: var(--color-background-inverse, var(--viewer-foreground));
          --viewer-hover: color-mix(in srgb, var(--viewer-text) var(--viewer-hover-alpha), transparent);
          --viewer-pressed: color-mix(in srgb, var(--viewer-text) var(--viewer-pressed-alpha), transparent);
          --viewer-border-hover: color-mix(in srgb, var(--viewer-text) var(--viewer-border-hover-alpha), transparent);
          --viewer-field-hover: color-mix(in srgb,
            var(--viewer-text) var(--viewer-outline-alpha), var(--viewer-canvas));
          --viewer-field-pressed: color-mix(in srgb,
            var(--viewer-text) var(--viewer-outline-pressed-alpha), var(--viewer-canvas));
          --viewer-action-hover: color-mix(in srgb, var(--viewer-action) 90%, var(--viewer-canvas));
          --viewer-action-pressed: color-mix(in srgb, var(--viewer-action) 82%, var(--viewer-canvas));
          --viewer-control-shadow: 0 1px 2px -1px rgb(0 0 0 / 0.08);
          --viewer-toolbar-shadow: 0 2px 4px rgb(0 0 0 / 0.02), 0 6px 16px -6px rgb(0 0 0 / 0.06);
          --viewer-tree-icon: #0169cc;
          --viewer-tree-background: color-mix(in srgb, var(--viewer-tree-icon) 10%, var(--viewer-canvas));
          --viewer-tree-hover: color-mix(in srgb, var(--viewer-tree-icon) 16%, var(--viewer-canvas));
          --viewer-panel-shadow: 0 2px 4px -1px rgb(0 0 0 / 0.08);
          --viewer-selection: #ecf2ff;
          --viewer-code-selection: color-mix(in srgb, var(--viewer-accent) 24%, var(--viewer-canvas));
          --viewer-search: #fff0b5;
          --viewer-accent: #0169cc;
          --viewer-comment: #596b60;
          --viewer-keyword: #7041a1;
          --viewer-number: #995109;
          --viewer-string: #17623b;
        }
        :root[data-theme="dark"] {
          color-scheme: dark;
          --viewer-background: #181818;
          --viewer-surface: #202020;
          --viewer-foreground: #ececec;
          --viewer-muted: #aaaaaa;
          --viewer-border: #383838;
          --viewer-change-added: #3fb950;
          --viewer-change-modified: #58a6ff;
          --viewer-change-deleted: #f85149;
          --viewer-hover-alpha: 12%;
          --viewer-pressed-alpha: 16%;
          --viewer-outline-alpha: 4%;
          --viewer-outline-pressed-alpha: 6%;
          --viewer-border-hover-alpha: 30%;
          --viewer-toolbar-shadow: 0 2px 4px rgb(0 0 0 / 0.12), 0 6px 16px -6px rgb(0 0 0 / 0.21);
          --viewer-tree-icon: #70b9ff;
          --viewer-tree-background: color-mix(in srgb, var(--viewer-tree-icon) 14%, var(--viewer-canvas));
          --viewer-tree-hover: color-mix(in srgb, var(--viewer-tree-icon) 20%, var(--viewer-canvas));
          --viewer-selection: #28364b;
          --viewer-search: #514411;
          --viewer-accent: #0285ff;
          --viewer-comment: #99b39f;
          --viewer-keyword: #d7acff;
          --viewer-number: #f3b77d;
          --viewer-string: #93d6ac;
        }
      `,
    },
  ],
  presets: [
    presetWind3(),
    presetIcons({
      collections: {tabler: () => tablerCollection},
      warn: true,
    }),
  ],
  safelist: ['border-0', 'h-screen', 'ui-editor-link', 'ui-tree-toggle', 'w-full'],
  shortcuts: {
    'tree-guides': [
      '[background-image:repeating-linear-gradient(to_right,',
      'transparent_0px,transparent_15px,var(--viewer-border)_15px,',
      'var(--viewer-border)_16px)]',
    ].join(''),
    'ui-button': [
      'ui-focus ui-transition inline-flex shrink-0 items-center justify-center gap-2 rounded-control',
      'border border-divider bg-canvas px-3 py-2 text-sm font-medium shadow-control',
      'enabled:hover:bg-control-hover enabled:hover:border-hover-border enabled:active:bg-control-pressed',
    ].join(' '),
    'ui-change-inset': 'sticky left-16 ml-16 w-[calc(100cqw-4rem)]',
    'ui-change-mark': [
      'pointer-events-none block h-full w-1',
      'data-[change=added]:bg-change-added data-[change=modified]:bg-change-modified',
      'data-[change=deleted]:h-2.5 data-[change=deleted]:w-2 data-[change=deleted]:bg-change-deleted',
      'data-[change=deleted]:[clip-path:polygon(0_0,100%_50%,0_100%)]',
    ].join(' '),
    'ui-change-marker': [
      'ui-focus inline-flex h-6 w-2.5 shrink-0 items-center justify-center bg-transparent p-0',
      'data-[boundary=before]:-translate-y-3 data-[boundary=after]:translate-y-3',
      'data-[boundary=first]:-translate-y-1.5',
    ].join(' '),
    'ui-code-editor': [
      '[container-type:inline-size]',
      'min-h-0 min-w-0',
      'flex-1 overflow-hidden [&_.cm-editor]:h-full',
      '[&_.cm-editor_.cm-scroller]:ui-code-text [&_.cm-scroller]:overflow-auto',
      '[&_.cm-editor_.cm-content]:pt-0 [&_.cm-editor_.cm-content]:pb-4',
      '[&_.cm-line]:pl-0 [&_.cm-line]:pr-6 [&_.cm-gutters]:bg-surface',
      '[&_.cm-editor_.cm-gutters]:border-r-0 [&_.cm-foldGutter_.cm-gutterElement]:p-0',
      '[&_.cm-lineNumbers_.cm-gutterElement]:ui-code-gutter',
      '[&_.cm-gutters]:text-muted [&_.cm-gutters]:border-divider [&_.cm-activeLine]:bg-selection',
      '[&_.cm-activeLineGutter]:bg-selection [&_.cm-activeLineGutter]:text-foreground',
      '[&_.cm-editor:has(.cm-selectionBackground)_.cm-activeLine]:bg-transparent',
      '[&_.cm-cursor]:border-foreground [&_.cm-focused]:outline-none',
      '[&_[data-navigation-modifier=true]_.ui-editor-link]:cursor-pointer',
      '[&_.cm-editor_.cm-selectionBackground]:bg-code-selection',
      '[&_.cm-editor.cm-focused>.cm-scroller>.cm-selectionLayer_.cm-selectionBackground]:bg-code-selection',
      'ui-code-syntax [&_.cm-search-match]:bg-search',
      '[&_.cm-foldPlaceholder]:border-0 [&_.cm-foldPlaceholder]:bg-selection [&_.cm-foldPlaceholder]:text-muted',
      '[&_.cm-search-active]:outline [&_.cm-search-active]:outline-accent',
    ].join(' '),
    'ui-code-fold': [
      'inline-flex h-6 w-5 shrink-0 items-center justify-center rounded bg-transparent text-muted',
      'hover:text-foreground',
      'focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent',
    ].join(' '),
    'ui-code-fold-placeholder': [
      'mx-1 inline-flex min-w-6 items-center justify-center rounded bg-selection px-1 text-muted',
      'focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent',
    ].join(' '),
    'ui-code-gutter': 'w-[calc(var(--code-number-width,2ch)+12px)] pl-0 pr-1.5',
    'ui-code-syntax': [
      '[&_.tok-keyword]:text-keyword [&_.tok-string]:text-string',
      '[&_.tok-bool]:text-keyword [&_.tok-atom]:text-keyword',
      '[&[data-language=html]_.tok-typeName]:text-keyword [&[data-language=html]_.tok-propertyName]:text-keyword',
      '[&[data-language=html]_.tok-meta]:text-comment',
      '[&[data-language=yaml]_.tok-propertyName]:text-keyword',
      '[&[data-language=toml]_.tok-propertyName]:text-keyword',
      '[&[data-language=ini]_.tok-propertyName]:text-keyword',
      '[&[data-language=properties]_.tok-propertyName]:text-keyword',
      '[&_.tok-content]:text-string [&_.tok-heading]:text-keyword',
      ...['css', 'scss', 'sass', 'less', 'xml', 'vue', 'svelte', 'astro'].flatMap((language) => [
        `[&[data-language=${language}]_.tok-typeName]:text-keyword`,
        `[&[data-language=${language}]_.tok-propertyName]:text-keyword`,
        `[&[data-language=${language}]_.tok-meta]:text-comment`,
      ]),
      '[&_.tok-comment]:text-comment [&_.tok-number]:text-number',
    ].join(' '),
    'ui-code-text': 'font-mono text-[13px] leading-6 [tab-size:2]',
    'ui-document-button': 'ui-button ui-document-control py-1',
    'ui-document-control': 'h-[calc(var(--font-text-sm-line-height,20px)_+_10px)]',
    'ui-editor-link':
      'cursor-text decoration-accent decoration-dotted underline-offset-4 hover:underline',
    'ui-entry-dialog': 'ui-unsaved-dialog w-[min(360px,90vw)]',
    'ui-field': [
      'ui-transition flex min-w-0 items-center gap-2 rounded-field border border-divider',
      'bg-canvas px-3 shadow-control',
      'hover:bg-control-hover hover:border-hover-border',
    ].join(' '),
    'ui-focus': [
      'focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
      'disabled:cursor-default disabled:opacity-40 disabled:shadow-none',
    ].join(' '),
    'ui-icon-button': [
      'ui-focus ui-transition inline-flex h-[var(--icon-button-size,32px)] w-[var(--icon-button-size,32px)]',
      'shrink-0 items-center justify-center rounded-pill',
      'bg-transparent text-muted enabled:hover:bg-hover enabled:hover:text-foreground enabled:active:bg-pressed',
      'aria-[expanded=true]:bg-hover aria-[expanded=true]:text-foreground',
    ].join(' '),
    'ui-input': [
      'ui-transition min-w-0 rounded-control border border-divider bg-canvas px-3 py-2 text-sm outline-none',
      'disabled:cursor-default disabled:opacity-40 disabled:shadow-none',
      'shadow-control placeholder:text-muted',
      'enabled:hover:bg-control-hover enabled:hover:border-hover-border',
    ].join(' '),
    'ui-navigation-button': 'ui-icon-button [--icon-button-size:26px] text-foreground',
    'ui-number-button': [
      'ui-focus ui-transition inline-flex h-full w-6 shrink-0 items-center justify-center rounded-pill p-0',
      'bg-hover enabled:hover:bg-pressed enabled:active:bg-pressed',
    ].join(' '),
    'ui-number-control': [
      'ui-document-control inline-flex shrink-0 items-center rounded-pill border border-divider',
      'bg-canvas p-0.5 text-sm text-foreground shadow-control',
    ].join(' '),
    'ui-number-field': [
      'flex h-full items-center gap-0 px-2 focus-within:outline focus-within:outline-2',
      'focus-within:outline-accent focus-within:-outline-offset-2',
    ].join(' '),
    'ui-number-input': [
      'w-[var(--number-width)] min-w-[2ch] max-w-[7ch] bg-transparent p-0 text-right tabular-nums outline-none',
      '[appearance:textfield]',
      '[&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
    ].join(' '),
    'ui-primary': [
      'ui-focus ui-transition inline-flex shrink-0 items-center justify-center gap-2 rounded-pill bg-action',
      'px-4 py-2 text-sm font-medium text-action-text shadow-control',
      'enabled:hover:bg-action-hover enabled:active:bg-action-pressed',
    ].join(' '),
    'ui-reference-row': [
      'ui-transition outline-none enabled:hover:bg-hover enabled:active:bg-pressed',
      'focus-visible:bg-selection',
      'focus-visible:shadow-[inset_3px_0_0_var(--color-ring-primary,var(--viewer-accent))]',
      'focus-visible:outline focus-visible:outline-2 focus-visible:outline-transparent focus-visible:-outline-offset-2',
    ].join(' '),
    'ui-row': 'ui-focus ui-transition enabled:hover:bg-hover enabled:active:bg-pressed',
    'ui-toolbar-icon-button':
      'ui-icon-button [--icon-button-size:var(--toolbar-control-height,33px)]',
    'ui-transition': [
      'transition-[background-color,border-color,color,box-shadow,opacity] duration-150 ease-[ease]',
      'motion-reduce:transition-none',
    ].join(' '),
    'ui-tree-toggle': [
      'ui-toolbar-icon-button border border-divider bg-canvas text-foreground shadow-toolbar',
      'aria-[expanded=true]:bg-tree-background aria-[expanded=true]:text-tree-icon',
      'aria-[expanded=true]:enabled:hover:bg-tree-hover aria-[expanded=true]:enabled:hover:text-tree-icon',
      'aria-[expanded=true]:enabled:active:bg-tree-hover',
    ].join(' '),
    'ui-unsaved-dialog': [
      'm-auto max-w-[min(480px,90vw)] rounded-panel border border-divider bg-canvas',
      'p-6 text-foreground shadow-toast backdrop:bg-black/30',
    ].join(' '),
  },
  theme: {
    animation: {
      counts: {'toast-dismiss': '1', 'toast-expire': '1'},
      durations: {'folder-skeleton': '500ms', 'toast-dismiss': '5s', 'toast-expire': '5s'},
      keyframes: {
        'folder-skeleton': '{from {visibility: hidden;} to {visibility: visible;}}',
        'toast-dismiss': '{0%, 97% {opacity: 1;} 100% {opacity: 0;}}',
        'toast-expire': '{0%, 100% {opacity: 1;}}',
      },
      properties: {'folder-skeleton': {'animation-fill-mode': 'both'}},
      timingFns: {'folder-skeleton': 'step-end'},
    },
    borderRadius: {
      control: 'var(--border-radius-md, 12px)',
      field: 'var(--border-radius-lg, 16px)',
      panel: 'var(--border-radius-xl, 20px)',
      pill: 'var(--border-radius-full, 9999px)',
      row: 'var(--border-radius-sm, 8px)',
    },
    boxShadow: {
      control: 'var(--shadow-sm, var(--viewer-control-shadow))',
      panel: 'var(--shadow-md, var(--viewer-panel-shadow))',
      toast: 'var(--shadow-lg, 0 8px 28px rgb(0 0 0 / 0.12))',
      toolbar: 'var(--viewer-toolbar-shadow)',
    },
    colors: {
      accent: 'var(--color-ring-primary, var(--viewer-accent))',
      action: 'var(--color-background-inverse, var(--viewer-foreground))',
      'action-hover': 'var(--viewer-action-hover)',
      'action-pressed': 'var(--viewer-action-pressed)',
      'action-text': 'var(--color-text-inverse, var(--viewer-background))',
      canvas: 'var(--color-background-primary, var(--viewer-background))',
      'change-added': 'var(--viewer-change-added)',
      'change-added-background':
        'color-mix(in srgb, var(--viewer-change-added) 12%, var(--viewer-canvas))',
      'change-deleted': 'var(--viewer-change-deleted)',
      'change-deleted-background':
        'color-mix(in srgb, var(--viewer-change-deleted) 12%, var(--viewer-canvas))',
      'change-deleted-muted':
        'color-mix(in srgb, var(--viewer-change-deleted) 8%, var(--viewer-canvas))',
      'change-modified': 'var(--viewer-change-modified)',
      'code-selection': 'var(--viewer-code-selection)',
      comment: 'var(--viewer-comment)',
      'control-hover': 'var(--viewer-field-hover)',
      'control-pressed': 'var(--viewer-field-pressed)',
      divider: 'var(--color-border-primary, var(--viewer-border))',
      foreground: 'var(--color-text-primary, var(--viewer-foreground))',
      hover: 'var(--viewer-hover)',
      'hover-border': 'var(--viewer-border-hover)',
      keyword: 'var(--viewer-keyword)',
      muted: 'var(--color-text-secondary, var(--viewer-muted))',
      number: 'var(--viewer-number)',
      pressed: 'var(--viewer-pressed)',
      search: 'var(--color-background-warning, var(--viewer-search))',
      selection: 'var(--color-background-info, var(--viewer-selection))',
      string: 'var(--viewer-string)',
      surface: 'var(--color-background-secondary, var(--viewer-surface))',
      'tree-background': 'var(--viewer-tree-background)',
      'tree-hover': 'var(--viewer-tree-hover)',
      'tree-icon': 'var(--viewer-tree-icon)',
    },
    fontFamily: {
      mono: 'var(--font-mono, ui-monospace, monospace)',
      sans: 'var(--font-sans, ui-sans-serif, system-ui, sans-serif)',
    },
    fontSize: {
      sm: ['var(--font-text-sm-size, 13px)', 'var(--font-text-sm-line-height, 20px)'],
      xs: ['var(--font-text-xs-size, 12px)', 'var(--font-text-xs-line-height, 18px)'],
    },
    fontWeight: {
      medium: 'var(--font-weight-medium, 500)',
      semibold: 'var(--font-weight-semibold, 600)',
    },
  },
})
