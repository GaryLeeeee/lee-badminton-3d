import Cocoa
import WebKit

@MainActor
final class GameApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, NSWindowDelegate {
    private var window: NSWindow!
    private var web: WKWebView!
    private var engine: Process?
    private var stdinPipe: Pipe?
    private var output: Pipe?
    private var address: URL?
    private var stopping = false
    private var didWarn = false
    private let smoke = ProcessInfo.processInfo.environment["FEATHER_SMOKE"] == "1"
    private let label = "飞羽对决"

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMenu()
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1440,height:900)
        let w = min(visible.width - 52, (visible.height - 98) * 1.66, 1610)
        let size = NSSize(width:max(900,w),height:max(555,w/1.66))
        let config = WKWebViewConfiguration()
        if smoke {
            let diagnostics = WKUserScript(source: """
                window.logs=[];
                let printError=(...args)=>window.logs.push(args.join(' '));
                console.error=printError;window.onerror=printError;
                window.addEventListener('unhandledrejection',e=>printError(e.reason));
                """, injectionTime:.atDocumentStart, forMainFrameOnly:true)
            config.userContentController.addUserScript(diagnostics)
        }
        config.preferences.isElementFullscreenEnabled = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsAirPlayForMediaPlayback = false
        web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: config)
        web.navigationDelegate = self
        web.allowsMagnification = false
        web.allowsBackForwardNavigationGestures = false
        let blue = NSColor(srgbRed:0.036,green:0.12,blue:0.25,alpha:1)
        web.underPageBackgroundColor = blue
        window = NSWindow(contentRect: NSRect(origin:.zero,size:size),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.title = label + "   ·   FEATHER RUSH"
        window.appearance = NSAppearance(named:.darkAqua)
        window.contentMinSize = NSSize(width:880,height:540)
        window.backgroundColor = blue
        window.isReleasedWhenClosed = false
        window.contentView = web
        window.delegate = self
        window.center()
        window.tabbingMode = .disallowed
        window.collectionBehavior = [.fullScreenPrimary]
        if smoke {
            window.orderFrontRegardless()
        } else {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps:true)
        }
        window.makeFirstResponder(web)
        launch()
    }
    private func setupMenu() {
        let main = NSMenu()
        func make(_ title:String) -> NSMenu {
            let item = NSMenuItem()
            let menu = NSMenu(title:title)
            item.submenu = menu
            main.addItem(item)
            return menu
        }
        let app = make(label)
        app.addItem(withTitle:"关于"+label, action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)),keyEquivalent:"")
        app.addItem(.separator())
        app.addItem(withTitle:"隐藏"+label,action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        app.addItem(withTitle:"退出"+label,action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let edit = make("编辑")
        for (title,action,key) in [("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            edit.addItem(withTitle:title,action:NSSelectorFromString(action),keyEquivalent:key)
        }
        let view = make("窗口")
        view.addItem(withTitle:"最小化",action:#selector(NSWindow.performMiniaturize(_:)),keyEquivalent:"m")
        view.addItem(withTitle:"切换全屏",action:#selector(NSWindow.toggleFullScreen(_:)),keyEquivalent:"f").keyEquivalentModifierMask = [.control,.command]
        view.addItem(withTitle:"关闭",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        NSApp.mainMenu = main
    }
    private func launch(){
        guard let path = Bundle.main.resourceURL else {return failed("未找到游戏资源。")}
        let proc = Process(), input = Pipe(), pipe = Pipe()
        engine = proc
        stdinPipe = input
        output = pipe
        proc.executableURL = path.appendingPathComponent("node")
        proc.arguments = [path.appendingPathComponent("server.cjs").path,"--parent"]
        proc.currentDirectoryURL = path
        proc.standardInput = input
        proc.standardOutput = pipe
        proc.standardError = FileHandle.standardError
        proc.environment = ["PATH":"/usr/bin:/bin:/usr/sbin:/sbin","LANG":"zh_CN.UTF-8"]
        proc.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                guard let self, !self.stopping else {return}
                self.failed("本机对战服务已退出，请重新打开游戏。")
            }
        }
        pipe.fileHandleForReading.readabilityHandler = { [weak self] source in
            let data = source.availableData
            if data.isEmpty {source.readabilityHandler = nil;return}
            guard let text = String(data:data,encoding:.utf8), let match = text.range(of:"http://127\\.0\\.0\\.1:[0-9]+/",options:.regularExpression), let url=URL(string:String(text[match])) else {return}
            DispatchQueue.main.async {
                guard let self, self.address == nil else{return}
                self.address = url
                self.web.load(URLRequest(url:url))
            }
        }
        do { try proc.run() } catch {failed("无法打开游戏服务，请确保应用文件完整。\n"+error.localizedDescription);return}
        DispatchQueue.main.asyncAfter(deadline:.now()+12) { [weak self] in
            guard let self, self.address == nil else{return}
            self.failed("本机对战服务没有响应，请关闭后重新打开。")
        }
    }
    private func failed(_ reason:String) {
        if didWarn || stopping {return}
        didWarn = true
        if smoke {print("TEST_FAIL",reason)}
        else {
            let alert = NSAlert()
            alert.messageText="无法运行"+label
            alert.informativeText=reason
            alert.runModal()
        }
        NSApp.terminate(nil)
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        guard let url = navigationAction.request.url, url.scheme=="http",url.host=="127.0.0.1",url.port==address?.port else {decisionHandler(.cancel);return}
        decisionHandler(.allow)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if smoke { smokeTest(attempt:0) }
    }
    private func smokeTest(attempt:Int) {
        if attempt % 5 == 0 {
            web.evaluateJavaScript("JSON.stringify({ready:document.readyState,visible:document.visibilityState,errors:window.logs,text:document.body.innerText.slice(0,180)})"){result,err in print("TEST_STATUS",result ?? "-",err?.localizedDescription ?? "")}
        }
        if attempt > 30 {return failed("启动超时")}
        web.evaluateJavaScript("Boolean(document.querySelector('#loading.done') && document.querySelector('.launch'))") { [weak self] ready,_ in
            guard let self else {return}
            if ready as? Bool == true {
                self.web.evaluateJavaScript("document.querySelector('.launch').click(); document.querySelector('.score').innerText") { [weak self] result, error in
                    print("TEST_SCORE", result ?? "nil",error?.localizedDescription ?? "")
                    guard let self else {return}
                    self.web.evaluateJavaScript("window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'Space'}))")
                    DispatchQueue.main.asyncAfter(deadline:.now()+1.3) {
                        self.web.evaluateJavaScript("document.querySelector('.speed').textContent") { result,error in
                            print("TEST_HIT", result ?? "nil",error?.localizedDescription ?? "")
                            self.testLobby()
                        }
                    }
                }
            } else {
                DispatchQueue.main.asyncAfter(deadline:.now()+0.4){self.smokeTest(attempt:attempt+1)}
            }
        }
    }
    private func testLobby(){
        let enter = """
            (() => {
              const press = name=>document.querySelector('[data-act="'+name+'"]').click();
              press('pause');press('quit');press('home');press('lan')
              setTimeout(()=>{press('create')},250);
              return 'entering'
            })()
            """
        web.evaluateJavaScript(enter) { [weak self] _,error in
            guard let self else{return}
            if let error {self.failed(error.localizedDescription);return}
            DispatchQueue.main.asyncAfter(deadline:.now()+1.5){
                self.web.evaluateJavaScript("JSON.stringify([document.querySelector('.code b')?.textContent, document.querySelector('.slot.self b')?.innerText,window.logs])") { result,error in
                    print("TEST_ROOM",result ?? "nil",error?.localizedDescription ?? "")
                    self.web.evaluateJavaScript("document.querySelector('[data-act=fill]')?.click()")
                    DispatchQueue.main.asyncAfter(deadline:.now()+0.4){
                        self.web.evaluateJavaScript("document.querySelector('[data-act=startNet]')?.click()")
                        DispatchQueue.main.asyncAfter(deadline:.now()+0.55){
                            self.web.evaluateJavaScript("document.querySelector('.service-prompt')?.innerText") { text,error in
                                print("TEST_LAN_SERVE",text ?? "nil",error?.localizedDescription ?? "")
                                NSApp.terminate(nil)
                            }
                        }
                    }
                }
            }
        }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {webView.reload()}
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {true}
    func applicationWillTerminate(_ notification: Notification) {
        stopping = true
        output?.fileHandleForReading.readabilityHandler = nil
        try? stdinPipe?.fileHandleForWriting.close()
        if let proc = engine, proc.isRunning {proc.terminate()}
    }
}
@main
struct FeatherRush {
    @MainActor static func main() {
        let application=NSApplication.shared
        let delegate=GameApp()
        application.setActivationPolicy(.regular)
        application.delegate=delegate
        withExtendedLifetime(delegate) { application.run() }
    }
}
