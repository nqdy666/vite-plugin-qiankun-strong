import cheerio, { CheerioAPI, Element } from 'cheerio'
import { PluginOption } from 'vite'

export const VIRTUAL_MODULE_ID = 'virtual:vite-plugin-qiankun-strong'
const RESOLVED_VIRTUAL_MODULE_ID = '\0' + VIRTUAL_MODULE_ID

const createQiankunHelper = (qiankunName: string) => {
  const appName = JSON.stringify(qiankunName)
  return `
  (function () {
    // 脚本在 qiankun 沙盒中同步执行，此时 window.proxy 一定是当前应用的 proxy。
    // 之后 ESM 模块异步求值时 window.proxy 可能已被同页面的其它微应用覆盖，所以这里先捕获下来。
    var __qkProxy = window.proxy;
    var __qkRawWindow = (function () {
      try {
        return (0, eval)('window');
      } catch (e) {
        return window;
      }
    })();

    var createDeffer = function (hookName) {
      var d = new Promise(function (resolve) {
        __qkProxy && (__qkProxy['vite' + hookName] = resolve);
      });
      return function (props) {
        return d.then(function (fn) { return fn(props); });
      };
    };
    var lifeCycle = {
      bootstrap: createDeffer('bootstrap'),
      mount: createDeffer('mount'),
      unmount: createDeffer('unmount'),
      update: createDeffer('update')
    };

    // 兼容旧版 helper.ts：它通过 window.proxy.qiankunName 读取应用名
    (function (global) {
      global.qiankunName = ${appName};
      global[${appName}] = lifeCycle;
    })(window);

    // 把同步捕获的 proxy 写到真实 window 的按应用名隔离注册表中，供真实 window 下的 ESM 模块读取
    if (__qkRawWindow) {
      var __qkHooks = __qkRawWindow.__QIANKUN_PLUGIN_HOOKS__ || (__qkRawWindow.__QIANKUN_PLUGIN_HOOKS__ = {});
      __qkHooks[${appName}] = {
        proxy: __qkProxy || null,
        poweredByQiankun: !!(__qkProxy && __qkProxy.__POWERED_BY_QIANKUN__)
      };
    }
  })();
`
}

// eslint-disable-next-line no-unused-vars
const replaceSomeScript = ($: CheerioAPI, findStr: string, replaceStr: string = '') => {
  $('script').each((i, el) => {
    if ($(el).html()?.includes(findStr)) {
      $(el).html(replaceStr)
    }
  })
}

const createImportFinallyResolve = (qiankunName: string) => {
  const appName = JSON.stringify(qiankunName)
  return `
    if (!__qkProxy) return;
    const qiankunLifeCycle = window.moudleQiankunAppLifeCycles && window.moudleQiankunAppLifeCycles[${appName}];
    if (!qiankunLifeCycle) {
      console.error('[vite-plugin-qiankun-strong] lifecycle for app ' + ${appName} + ' was not registered; make sure the entry module calls renderWithQiankun from "virtual:vite-plugin-qiankun-strong" (or helper) synchronously');
      return;
    }
    __qkProxy.vitemount((props) => qiankunLifeCycle.mount(props));
    __qkProxy.viteunmount((props) => qiankunLifeCycle.unmount(props));
    __qkProxy.vitebootstrap(() => qiankunLifeCycle.bootstrap());
    __qkProxy.viteupdate((props) => qiankunLifeCycle.update(props));
  `
}

const createVirtualModuleCode = (qiankunName: string) => {
  const appName = JSON.stringify(qiankunName)
  return `
const __qkAppName = ${appName};

export const qiankunName = __qkAppName;

export const getQiankunWindow = () => {
  if (typeof window === 'undefined') return {};
  const hooks = window.__QIANKUN_PLUGIN_HOOKS__;
  const hook = hooks && hooks[__qkAppName];
  if (hook && hook.proxy) return hook.proxy;
  return window;
};

export const qiankunWindow = getQiankunWindow();

export const isQiankun = () => {
  const win = getQiankunWindow();
  return !!(win && win.__POWERED_BY_QIANKUN__);
};

export const renderWithQiankun = (qiankunLifeCycle) => {
  if (!isQiankun()) return;
  if (!window.moudleQiankunAppLifeCycles) {
    window.moudleQiankunAppLifeCycles = {};
  }
  window.moudleQiankunAppLifeCycles[__qkAppName] = qiankunLifeCycle;
};

export default renderWithQiankun;
`
}

export type MicroOption = {
  useDevMode?: boolean
}
type PluginFn = (qiankunName: string, microOption?: MicroOption) => PluginOption;

const hasProtocol = (url: string) => /^(?:[a-z][a-z\d+\-.]*:|\/\/)/i.test(url)

const htmlPlugin: PluginFn = (qiankunName, microOption = {}) => {
  let isProduction: boolean
  let base = ''

  const module2DynamicImport = ($: CheerioAPI, scriptTag: Element) => {
    if (!scriptTag) {
      return
    }
    const script$ = $(scriptTag)
    const moduleSrc = script$.attr('src')
    script$.removeAttr('src')
    script$.removeAttr('type')
    if (!moduleSrc) {
      return script$
    }
    let importSrc = JSON.stringify(moduleSrc)
    if (microOption.useDevMode && !isProduction) {
      importSrc = `(window.proxy ? (window.proxy.__INJECTED_PUBLIC_PATH_BY_QIANKUN__ + '..') : '') + ${importSrc}`
    } else if (isProduction && !hasProtocol(moduleSrc)) {
      // 生产环境按 qiankun 注入的 publicPath 动态解析入口 URL，适配子应用部署在非根路径 / 不同源 / 动态 publicPath 的场景
      importSrc = `(function () {
        var src = ${JSON.stringify(moduleSrc)};
        var proxy = window.proxy;
        var publicPath = proxy && proxy.__INJECTED_PUBLIC_PATH_BY_QIANKUN__;
        if (!publicPath) return src;
        try {
          return new URL(src, publicPath).toString();
        } catch (e) {
          return src;
        }
      })()`
    }
    script$.html(`import(${importSrc})`)
    return script$
  }

  return {
    name: 'qiankun-html-transform',

    resolveId (id) {
      if (id === VIRTUAL_MODULE_ID) {
        return RESOLVED_VIRTUAL_MODULE_ID
      }
      return null
    },

    load (id) {
      if (id === RESOLVED_VIRTUAL_MODULE_ID) {
        return createVirtualModuleCode(qiankunName)
      }
      return null
    },

    configResolved (config) {
      isProduction = config.command === 'build' || config.isProduction
      base = config.base
    },

    configureServer (server) {
      return () => {
        server.middlewares.use((req, res, next) => {
          if (isProduction || !microOption.useDevMode) {
            next()
            return
          }
          const end = res.end.bind(res)
          res.end = (...args: any[]) => {
            let [htmlStr, ...rest] = args
            if (typeof htmlStr === 'string') {
              const $ = cheerio.load(htmlStr)
              module2DynamicImport($, $(`script[src=${base}@vite/client]`).get(0))
              htmlStr = $.html()
            }
            end(htmlStr, ...rest)
          }
          next()
        })
      }
    },
    transformIndexHtml (html: string) {
      const $ = cheerio.load(html)
      const moduleTags = $('body script[type=module], head script[crossorigin=""]')
      if (!moduleTags || !moduleTags.length) {
        return
      }
      const len = moduleTags.length
      moduleTags.each((i, moduleTag) => {
        const script$ = module2DynamicImport($, moduleTag)
        if (len - 1 === i) {
          const importCode = script$?.html()
          script$?.html(`(function () {
            const __qkProxy = window.proxy;
            ${importCode}.catch((error) => {
              console.error('[vite-plugin-qiankun-strong] failed to load entry module of app ' + ${JSON.stringify(qiankunName)} + ':', error);
            }).finally(() => {
              ${createImportFinallyResolve(qiankunName)}
            });
          })()`)
        }
      })

      $('body').append(`<script>${createQiankunHelper(qiankunName)}</script>`)
      const output = $.html()
      return output
    }
  }
}

export default htmlPlugin
