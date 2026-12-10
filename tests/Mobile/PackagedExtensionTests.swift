import WebKit
import XCTest

/// Run the installed app's scripts across real WebKit content worlds. The
/// fixture supplies a known opposing bench Pokémon without joining a battle.
@MainActor
final class PackagedExtensionTests: XCTestCase, WKNavigationDelegate {
    private let site = URL(string: "https://play.pokemonshowdown.com/")!
    private var navigationFinished: XCTestExpectation?

    func testInstalledExtensionInWebKit() async throws {
        let plugins = try XCTUnwrap(Bundle.main.builtInPlugInsURL)
        let urls = try FileManager.default.contentsOfDirectory(at: plugins, includingPropertiesForKeys: nil)
        let bundle = try XCTUnwrap(urls.compactMap(Bundle.init(url:)).first {
            $0.bundleIdentifier == (Bundle.main.bundleIdentifier ?? "") + ".Extension"
        })
        let config = WKWebViewConfiguration()
        if #available(iOS 18.4, *) {
            // WebKit reads the manifest, installs CSS, and applies site grants.
            let webExtension = try await WKWebExtension(appExtensionBundle: bundle)
            let context = WKWebExtensionContext(for: webExtension)
            let controller = WKWebExtensionController(configuration: .nonPersistent())
            config.webExtensionController = controller
            context.setPermissionStatus(.deniedExplicitly, for: site)
            try controller.load(context)
            defer { try? controller.unload(context) }
            let webView = WKWebView(frame: .zero, configuration: config)
            try await loadFixture(in: webView)
            let denied = try await webView.evaluateJavaScript(Self.probeBridge)
            XCTAssertEqual(denied as? Bool, false)

            context.setPermissionStatus(.grantedExplicitly, for: site)
            try await checkLockedCard(in: webView)
        } else {
            // iOS 18.0–18.3 supports Safari extensions, but doesn't expose
            // WKWebExtensionController to apps. Exercise the same packaged
            // entry points across a page world and an isolated world here.
            for (name, time, world): (String, WKUserScriptInjectionTime, WKContentWorld) in [
                ("bridge", .atDocumentStart, .page), ("content", .atDocumentEnd, .defaultClient),
            ] {
                let url = try XCTUnwrap(bundle.url(forResource: name, withExtension: "js"))
                let script = try String(contentsOf: url, encoding: .utf8)
                config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: time,
                                                                       forMainFrameOnly: true, in: world))
            }
            try await checkLockedCard(in: WKWebView(frame: .zero, configuration: config))
        }
    }

    private func checkLockedCard(in webView: WKWebView) async throws {
        let window = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows).first(where: \.isKeyWindow))
        webView.frame = window.bounds
        window.addSubview(webView)
        defer { webView.removeFromSuperview() }
        try await loadFixture(in: webView)
        let result = try await webView.callAsyncJavaScript("""
            const target = document.querySelector('[data-tooltip]');
            const wrapper = document.querySelector('#tooltipwrapper');
            const card = wrapper.firstElementChild;
            // Safari may inject a document_idle script just after navigation finishes.
            for (let i = 0; i < 60 && !target.hasAttribute('tabindex'); i++) {
                await new Promise(resolve => setTimeout(resolve, 25));
            }
            target.dispatchEvent(new PointerEvent('pointerdown', {pointerType:'touch', bubbles:true}));
            target.dispatchEvent(new Event('touchstart', {bubbles:true}));
            wrapper.classList.add('tooltip-locked');
            for (let i = 0; i < 60 && !card.querySelector('.showdown-helper'); i++) {
                await new Promise(resolve => setTimeout(resolve, 25));
            }
            const section = card.querySelector('.showdown-helper');
            const description = document.getElementById(target.getAttribute('aria-describedby'));
            return {helperFirst: !!section && card.firstElementChild === section,
                    iceMatchup: section?.textContent.includes('Ice') ?? false,
                    accessible: !!description && section?.contains(description),
                    focusedTitle: document.activeElement === section?.querySelector('h3'),
                    scrollable: getComputedStyle(card).overflowY === 'auto' && card.scrollHeight > card.clientHeight,
                    nativeLast: card.lastElementChild.id === 'native'};
            """, arguments: [:], in: nil, contentWorld: .page)
        let checks = try XCTUnwrap(result as? [String: Bool])
        for key in ["helperFirst", "iceMatchup", "accessible", "focusedTitle", "nativeLast"] {
            XCTAssertEqual(checks[key], true, key)
        }
        if #available(iOS 18.4, *) {
            XCTAssertEqual(checks["scrollable"], true, "WebKit loaded the extension stylesheet")
        }
    }

    private func loadFixture(in webView: WKWebView) async throws {
        let loaded = expectation(description: "Battle fixture loaded")
        navigationFinished = loaded
        webView.navigationDelegate = self
        webView.loadSimulatedRequest(URLRequest(url: site), responseHTML: Self.fixture)
        await fulfillment(of: [loaded], timeout: 10)
        navigationFinished = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        navigationFinished?.fulfill()
    }

    private static let probeBridge = """
        (() => {
            let answered = false;
            document.addEventListener('showdown-helper:response', () => { answered = true }, {once:true});
            document.dispatchEvent(new CustomEvent('showdown-helper:request', {detail:JSON.stringify({
                id:1, roomId:'battle-gen9ou-1', descriptor:'pokemon|1|0'
            })}));
            return answered;
        })()
        """

    private static let fixture = """
        <!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <style>#tooltipwrapper {position:absolute;top:50%;left:10px}
        .tooltip {position:absolute;bottom:0;width:300px} #native {min-height:150vh}</style>
        <div id="room-battle-gen9ou-1"><span class="has-tooltip" data-tooltip="pokemon|1|0">Garchomp</span></div>
        <div id="tooltipwrapper" role="tooltip"><div class="tooltip tooltip-pokemon"><p id="native">Garchomp</p></div></div>
        <script>
        const mySide = {sideid:'p1', active:[]};
        const farSide = {sideid:'p2', active:[], pokemon:[{speciesForme:'Garchomp', level:100}]};
        const room = {id:'battle-gen9ou-1', side:'p1', request:{side:{id:'p1'}},
            el:document.getElementById('room-battle-gen9ou-1'),
            battle:{gen:9, tier:'[Gen 9] OU', gameType:'singles', nearSide:mySide, mySide, farSide,
                sides:[mySide,farSide], dex:{species:{get:() => ({exists:true, name:'Garchomp', types:['Dragon','Ground']})}}}};
        window.app = {rooms:{[room.id]:room}};
        </script>
        """
}
