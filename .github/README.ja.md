<div align="center">

<picture>
<source media="(prefers-reduced-motion: reduce)" srcset="media/opening-ja.png">
<img src="media/opening-ja.gif" alt="MotionPad Studio：アイデアを伝えて、足で遊ぶゲームに。工具の壁に貼った八枚の紙が、レンチの一回しごとにフロアマットへ変わる" width="100%">
</picture>

<h1>MotionPad Studio</h1>

<p><b>AI エージェントが、足で遊ぶフロアマットのウェブゲームを作り、試遊し、検査して、署名済みのゲームパッケージを渡してくれます。</b></p>

<p>
<a href="https://github.com/genius-gh/MotionPad-Studio/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/genius-gh/MotionPad-Studio/actions/workflows/ci.yml/badge.svg"></a>
<a href="../LICENSE"><img alt="licence: Apache-2.0" src="https://img.shields.io/badge/licence-Apache--2.0-green"></a>
<img alt="Node 24 or newer" src="https://img.shields.io/badge/node-%E2%89%A5%2024-339933">
<img alt="works with Claude Code · Codex" src="https://img.shields.io/badge/works%20with-Claude%20Code%20%C2%B7%20Codex-d97757">
</p>

<p><a href="../README.md">English</a> · <a href="README.zh-Hant.md">繁體中文</a> · <a href="README.zh-Hans.md">简体中文</a> · <b>日本語</b></p>

<img src="media/hero.jpg" alt="五つのサンプルゲーム（ネオングリッド、ウォータースライダー、ランタン・トレイル、ラバ・ホップ、ペダル・パルズ）のカバー画像と、スマートフォンでのスキャン用に Studio が開く QR コードのページ" width="100%">

</div>

**MotionPad Studio** は、コーディングエージェント（Claude Code、Codex）が、3x3 のフロアマットを足で踏んで遊ぶウェブゲームを作るためのツールキットです。作りたいゲームを伝えると、エージェントがテンプレート（素の WebGL、three.js、Godot 4）からプロジェクトを作り、ヘッドレスブラウザで試遊し、ゲームアプリが適用するルールで検査し、署名済みの `.mpsg` ゲームパッケージを書き出します。ゲームはマットを `window.MotionPad` からしか読みません。パソコンではキーボードがマットの代わりになります。あなたの出番が必要な手順（スマートフォンでのスキャン、パスフレーズの入力）では、Studio がブラウザにページを開いて待ちます。

Studio にはアカウントがなく、ツール自体は何も収集せず、サーバーにも接続しません（唯一の例外は、あなた自身が実行する `npm install` です。`create --kit webgl-3d` は three.js を取得します）。公開サービス（たとえば [MotionPad Plaza](https://motionpad-plaza.genius-gh.com/)）にパッケージをアップロードすると、そのサービスはパッケージとあなたのアカウントを受け取ります。

## エージェントにそのまま渡すプロンプト

次のプロンプトを、コーディングエージェント（Claude Code、Codex、またはコマンドを実行できるエージェント）に一つずつ貼り付けてください。山かっこの部分は自分のアイデアに置き換えます。

**1. インストールしてゲームを作り始める**

```text
MotionPad Studio をインストールして、マットで遊ぶゲームを作り始めてください。
1. Node.js が 24 以上か確認してください。足りなければ更新の方法を教えてください。自分ではインストールしないでください。
2. 先に私に確認してから、`npm install -g motionpad-studio` を実行してください。失敗したら止まって、どうするか私に聞いてください。代わりにこのフォルダーにインストールしたり、npx に切り替えたりしないでください。
3. `mpstudio doctor`（Windows では `mpstudio.cmd doctor`）を実行し、このコンピューターに足りないものをわかりやすい言葉で教えてください。
4. このフォルダーで `mpstudio init . --mcp` を実行し、表示された次の手順に従ってください。
5. `mpstudio skill motionpad-game` の出力を読んで、それに従ってください。このフォルダーの中に新しいフォルダーを作ってゲームを作ってください：<あなたのアイデア。例：「二人で落ちてくる星を踏む速さを競う」>。質問は三つまでにして、最初に遊べる版を作り、開いて見せてください。
パスフレーズを私の代わりに入力しないでください。何もアップロードしないでください。
```

**2. ゲームがすでにあるフォルダーで続ける**（Studio はインストール済み）

```text
このフォルダーは MotionPad のマットで遊ぶゲームです。`mpstudio init .` を実行してルールをつなぎ、`mpstudio skill motionpad-game` を読んで続けてください。
```

**3. すでにあるゲームを持ち込む**（Studio はインストール済み）

```text
<フォルダー> に、すでに作った Web ゲームがあります。元のファイルは変えず、コピーの上で作業してください。`mpstudio doctor` を実行し、`mpstudio skill adapt-game` を読んで従ってください。何かを変える前に、足りないものを教えて、どの動作を必ず残すか私に聞いてください。
```

**4. 仕上げてスマートフォンで遊ぶ**

```text
ゲームをチェックし、通らなかった所を直して、署名付きのパッケージを書き出してください。パスフレーズや QR コードなど、私が必要な手順があれば、そのページを開いて何をすればよいか教えてください。終わったら、ファイルの場所と、スマートフォンに入れる方法を教えてください。
```

**5. ゲームに自動デモをつける**（Studio はインストール済み）

```text
このフォルダーは MotionPad のマットで遊ぶゲームです。自動デモをつけてください。誰も踏んでいなくても、ゲームがひとりでに始まり、上手に進み、終わったらまた始まって、遊び方が見てわかるようにします。まず `mpstudio doctor` を実行し、Studio が 0.4.0 より古ければ、止まって更新の方法を教えてください。次に `mpstudio skill motionpad-game attract.md` を読んで、それに従ってください。人が遊ぶときの動きは何も変えないでください。最後に、ひとりでに遊んでいる画面を見せ、私が自分で見られるアドレスを伝えて、変えたところを教えてください。何もアップロードしないでください。
```

途中では、やりたいことを自分の言葉で伝えれば大丈夫です。例と、それで起こることは次のとおりです。

| あなたの言葉 | 起こること |
|---|---|
| 「2 人用で、1 人が走って 1 人がジャンプ。three.js で。」 | `mat-game-design` がレイアウトと各プレイヤーの位置名を決め、`webgl-game` が `webgl-3d` テンプレートで作ります。もう一つの道は Godot 4（`godot-game`）です。 |
| 「プレイヤーがマスをよく踏み外す。」 | `technique-picker` が一覧から許容や判定幅の拡大を提案し、選んだ内容を `DESIGN-CHOICES.md` に記録して、`playtest` をもう一度走らせます。 |
| 「タイトル画面とレベル選択を足で選べるようにして。」 | キャプテン（アプリが指定した人、指定がなければ最初に踏んだ人）が操作するメニューで、手でのタッチにも対応します。メニューモジュールはテンプレートに入っています。 |
| 「音楽を足して。」 | `game-audio` がマットの邪魔にならない音を用意し、`check --session-audio` がゲームの再生するすべての音を測定します。 |
| 「できた？」 | `check` が静的スキャン、マットのレイアウトごとのヘッドレス試遊、音の測定を行い、エージェントは PASS か、各指摘と対処を引用して報告します。 |
| 「どう遊ぶのか、みんなに見せたい。」 | プレビューで遊んで「直前の 10 秒を残す」を押すか、`video` にコンピューターのプレイヤーの様子を録画させます。AI が複数の場面をつないで短い予告編にすることもできます。プレビュー動画は `game.json` の隣に置かれ、`export` がパッケージの隣にも置きます。掲載するときはパッケージとは別にアップロードします。 |
| 「ひとりでに遊ぶところを見せたい。」 | ゲームに自動デモのモードがつきます。メニューを飛ばし、終わるとまた始まり、ゲームが示すマスを Studio のコンピューターのプレイヤーが踏みます（`motionpad-game` の `attract.md`）。テンプレートから作った新しいゲームには最初からあります。プレビュー動画を自分で作っていなければ、`export` が自動デモから録画します。 |
| 「書き出して。」 | `export` がビルド、検査、署名をして `<id>.mpsg` を作ります。`waiting-for-person` と表示されたら、エージェントがページの求める内容を伝えて待ちます。 |
| 「スマホで試したい。」 | `pair` がスキャン用ページを開きます。MotionPad Play の入った Android スマートフォンで読み取ると、パッケージを 1 回だけダウンロードします。 |
| 「プログラムは書けません。今どうなってる？」 | `dashboard` が読み取り専用のページを開き、プロジェクト、マット、結果、チュートリアルを表示します。 |

## インストール

Node.js 24 以上と、`check`、`playtest`、`export` のための Google Chrome（または Chrome／Chromium の実行ファイルを指す `MPSTUDIO_BROWSER`）が必要です。Godot 4.7 とそのウェブ書き出しテンプレートは Godot のゲームにだけ必要です。

パッケージは npm の公開レジストリに `motionpad-studio` として載っているので、一行でインストールできます。npm のアカウントも Git もいりません。

```sh
npm install -g motionpad-studio
mpstudio doctor      # このコンピューターにあるもの、足りないもの
mpstudio init .      # ゲームのフォルダーで：エージェントをスキルにつなぐ（--mcp で MCP サーバーも）
```

同じ行で最新版に更新できます（または `npm install -g motionpad-studio@latest`）。GitHub の各リリースにも、パッケージが決まった名前の一つのファイルとして付いています。npm のレジストリに届かないコンピューターや、特定のファイルを使い続けたいときのためです。`npm install -g https://github.com/genius-gh/MotionPad-Studio/releases/latest/download/motionpad-studio.tgz` は最新のリリースを、`releases/download/v<版>/motionpad-studio.tgz` は特定のリリースをインストールします。`npx -y -p motionpad-studio mpstudio <コマンド>` は、インストールせずにコマンドを一度だけ実行するためのものです（インストールするか決める前に `doctor` を実行する、など）。この方法でゲームを作らないでください。npx を通るコマンドは毎回遅く、`mpstudio-mcp` は PATH にないので、`init --mcp` が書くサーバー設定は起動しません。

clone から（Studio 自体を変更する方法でもあります。Git が必要です）：

```sh
git clone https://github.com/genius-gh/MotionPad-Studio
cd MotionPad-Studio
npm ci
npm link             # mpstudio と mpstudio-mcp を PATH に置きます。使わない場合は node <clone>/src/cli/mpstudio.mjs
```

Windows の PowerShell では `mpstudio.cmd` と入力してください。PowerShell は先に `mpstudio.ps1` を選び、Windows は許可されていないスクリプトの実行を止めるためです。

スキルはツールと一緒に、同じ版でインストールされます。エージェントは `mpstudio skill <名前>` で読みます（`mpstudio skill` で一覧）。そのため、更新で場所が変わるフォルダーを指すものは何もありません。`mpstudio init` はこのルールをゲームのフォルダーの `AGENTS.md` に、自分だけが管理する二行の `motionpad` マーカーの間に書き、それを読み込む `CLAUDE.md` も書きます。`--mcp` を付けると、フォルダーの `.mcp.json`（Claude Code）と `.codex/config.toml`（Codex）に、既存のサーバーと並べて MCP サーバーも追加します。これらのファイルにあなたが書いた内容には触れません。`mpstudio init --remove` で Studio の部分を取り除けます。clone では [`AGENTS.md`](../AGENTS.md) がエージェントを同じスキルに案内します。Claude Code と Codex には、`plugin/` フォルダーがスキルと MCP サーバーをまとめて提供します。clone からの読み込み方と、確認できたこと・できていないことは [`plugin/README.md`](../plugin/README.md) にあります。

このリポジトリは Claude Code と Codex のプラグインマーケットプレイスでもあり、エージェントは clone の場所を知らなくてもスキルと MCP サーバーの設定を受け取れます。プラグインにツール本体は入っていません。サーバー設定は PATH 上の `mpstudio-mcp` を起動するので、ツールも上のとおりインストールしてください。

```sh
claude plugin marketplace add genius-gh/MotionPad-Studio      # Claude Code
claude plugin install motionpad-studio@motionpad-studio
codex plugin marketplace add genius-gh/MotionPad-Studio       # Codex
codex plugin add motionpad-studio@motionpad-studio
```

リリースごとに上げる版番号は一つ、`package.json` のもので、プラグインのマニフェストはそれを写します。Claude Code はこの番号が変わったときだけプラグインを更新します。`claude plugin marketplace update motionpad-studio` と `claude plugin update motionpad-studio@motionpad-studio` を実行するか、`/plugin` でこのマーケットプレイスの自動更新をオンにします（既定ではオフ）。Codex では `codex plugin marketplace upgrade motionpad-studio` を実行します。ツールは `npm install -g motionpad-studio@latest` で更新します（リリースのファイルからインストールした場合は、同じ `npm install -g` の行をもう一度実行します）。clone では `git pull` と `npm ci` です。ゲームのプロジェクトは `mpstudio upgrade <dir>` で更新します。まず計画を表示し、`--apply` を付けたときだけ書き込み、あなたが変えたファイルは上書きしません。`mpstudio doctor` はツール、スキル、プロジェクトのどれが遅れているかを示し、[CHANGELOG.md](../CHANGELOG.md) には各版の変更と古いプロジェクトですることがあります。

## Claude または ChatGPT のデスクトップアプリで使う

一度つなげば、アプリの AI が自分でビルド、チェック、プレビュー、エクスポートを行います。ツールはあなたのコンピューターで動き、コマンドの入力は要りません。どちらの方法も Windows と macOS で使えます。すべての手順、削除と更新、そして実際のアプリでどこまで確認できたかは [docs/mcp.md](../docs/mcp.md) にあります。Google Chrome が必要です。

- **Claude**：[motionpad-studio.mcpb](https://github.com/genius-gh/MotionPad-Studio/releases/latest/download/motionpad-studio.mcpb) をダウンロードしてダブルクリックし、ゲームを置くフォルダーを選びます。Node.js のインストールは不要です（3D のキットだけ必要）。次に Cowork か Code で同じフォルダーを選んでタスクを始めます。普通のチャットでは、すでにあるゲームのビルド、チェック、プレビュー、エクスポートはできますが、ゲームを書くことはできません。接続の確認：**+ > Connectors** に MotionPad Studio が出ます。削除：**Settings > Desktop app > Extensions** の **Uninstall**。更新：ファイルをもう一度ダウンロードし、同じ方法で入れます。
- **ChatGPT**：Node.js 24 以降を入れ、`npm install -g motionpad-studio` を一度実行します。**Settings > MCP servers > Add server** で **STDIO** を選び、コマンドに `mpstudio-mcp`、引数に `--root` とゲームを置くフォルダーのフルパスを入れ、保存して **Restart** を押します。次にそのフォルダーをプロジェクトとして開きます。接続の確認：`/mcp` と入力すると一覧に出ます。削除：同じページで消します。更新：`npm install -g motionpad-studio@latest`。

それから、こう伝えます：

```text
MotionPad Studio のツールを使ってください。まずスキル motionpad-game を読み、新しいフォルダーで私と一緒にマットで遊ぶゲームを作ってください：<あなたのアイデア>。質問は三つまでにして、最初に遊べる版を作り、開いて見せてください。ツールはこのコンピューターで動きます。コマンドやスクリプトの実行を私に頼まないでください。パスフレーズを私の代わりに入力しないでください。何もアップロードしないでください。
```

**すでにあるゲームを続ける：**

```text
MotionPad Studio のツールを使ってください。フォルダー <ゲームのフォルダー> は MotionPad のマットで遊ぶゲームです。まずそのフォルダーにツール init を実行し、スキル motionpad-game を読み、ツール status を実行して、ゲームがどこまでできているか教えてから、私と一緒に続けてください。ツールはこのコンピューターで動きます。コマンドやスクリプトの実行を私に頼まないでください。パスフレーズを私の代わりに入力しないでください。何もアップロードしないでください。
```

## 一つのフォルダー、複数のエージェント

複数のエージェント（Claude Code、Codex、または同じエージェントの複数のセッション）が、同じフォルダーでそれぞれゲームを作れます。次のように準備します。

- **ツールはグローバルに一度だけインストールします**（`npm install -g motionpad-studio`）。そうすれば、どのエージェントも同じ版、同じチェック、同じスキルで動きます。ゲームごとにコピーを入れると、同じ問題があるゲームでは止められ、別のゲームでは通ってしまうことがあります。共有フォルダーにインストールすると、そこに `package.json` と `node_modules` ができます（下を参照）。
- **エージェントごとに自分のゲームフォルダーを決めます**。たとえば一つのエージェントは `mpstudio create racer`、別のエージェントは `mpstudio create puzzle` とし、それぞれ自分のフォルダーだけで作業するよう伝えます。Studio はエージェント同士を分けません。`mpstudio init . --mcp` が共有フォルダーに追加する MCP サーバーは、その中のどのゲームにも届きます。
- **共有フォルダーには `package.json` と `node_modules` を置かず**、そこで `npm install` を実行しないでください。Node と Studio のビルドはゲームより上のフォルダーでもパッケージを探すので、ゲームが使っているのに書いていないパッケージが、このコンピューターでは共有フォルダーから見つかり、別のコンピューターではビルドに失敗します。また共有フォルダーに `package.json` があると、自分の `package.json` がないゲームフォルダーで実行した `npm install` は共有フォルダーにインストールされます。
- **エージェントがそろっているか確かめます。** 各エージェントに次の三つのコマンドを実行してもらいます。三つの結果が、どのエージェントでも同じでなければなりません。

```sh
command -v mpstudio            # 同じパス（macOS と Linux のシェル）
mpstudio doctor                # 同じ最初の行 studio-version: mpstudio <版>
mpstudio status <そのゲーム>   # 同じ author key: present, fingerprint <...> の行
```

Node のバージョン管理ツールでは Node の版ごとにグローバルのパッケージが分かれることがあり、別の Node の版で起動したエージェントは別の Studio を動かしていることがあります。`doctor` の `node:` の行も比べてください。作者キーはホームフォルダーにあるので、このコンピューターであなたとして動くエージェントはどれも同じキーで署名し、どのゲームも同じ作者のものになります。コンテナーの中、別のホームフォルダー、または `MPSTUDIO_KEY_DIR` が別の場所を指しているエージェントはこのキーを見つけられず、最初の `export` で新しいキーを作ります。そのエージェントのゲームは別の作者のものになります。キーができていれば、三つ目のチェックで署名する前にわかります。どのエージェントもまだ `author key: none` と表示するときは、一つのエージェントでキーを作り（`mpstudio keygen`、またはその最初の `export`）、ほかのエージェントがエクスポートする前に、全員で三つ目のチェックをもう一度実行してください。ゲームがまだないときは、`mpstudio key show` が同じフィンガープリントを表示します。

## クイックスタート

```sh
mpstudio create my-game --kit webgl-2d --title "My Game"   # テンプレート: webgl-2d、webgl-3d、godot
mpstudio tags --group kind             # ジャンルを一つ選び、その id を my-game/game.json の "tags" に書く（例: ["arcade"]）
mpstudio preview my-game --open        # 遊ぶ。キー Q W E / A S D / Z X C が 1 から 9 のマス
mpstudio playtest my-game              # ヘッドレスで 1 回試遊し、スクリーンショットを保存
mpstudio check my-game                 # PASS で終わること
mpstudio export my-game                # 署名済みの my-game/my-game.mpsg
mpstudio pair my-game/my-game.mpsg     # スマートフォンで読む QR コードのページ
```

作者キーがまだなければ、最初の `export` がパスフレーズなしで作り、バックアップを取るよう伝えます。既存の `.mpsg` は上書きされません（次のファイル名は `my-game-2.mpsg`）。

## 仕組み

アイデアは数分で遊べる試作になり、検査に通るまでループを繰り返します。

| 手順 | 動くもの | 得られるもの |
|---|---|---|
| アイデア | `mat-game-design`、`technique-picker` | レイアウトと短い設計メモ：小さなゲームは一つ（`DESIGN-CHOICES.md`）、大きなゲームは二つ（`CONCEPT.md` も） |
| 試作 | `create`、`build`、`preview` | キーボードで遊べるゲーム |
| 試遊 | `playtest` | 選んだゲーム状態でのスクリーンショット |
| 検査 | `check` | 静的スキャン、レイアウトごとのヘッドレス試遊、音の測定 |
| 書き出し | `export` | 署名済みの `.mpsg`。書き出す前に取り込み側のルールで読み戻します |

マットは 3x3 の正方形に並んだ 9 マスで、足で踏みます。1 人から 8 人まで同時に遊べます。レイアウトがマスをプレイヤーに割り振り、ゲームは `window.MotionPad` から踏まれたことと誰が踏んだかを知ります。パッケージ、レイアウト、`game.json` の `players` 設定は [docs/game-package.md](../docs/game-package.md) にあります。

パソコンで通ることは、スマートフォンで通ることではありません。デスクトップのブラウザはスマートフォンの Web ビューではなく、実際のマットも使っていません。スキルは、エージェントが毎回そう伝えるように求めています。

## あなたが必要な場面

- **スマートフォンでのスキャン**。`pair`（と、スマートフォンがマットになる `preview --sensor`）で必要です。Studio が QR コード付きのページを開いて待ちます。
- **パスフレーズ**。作者キーに設定している場合だけです。ブラウザに開くページで入力します。エージェントを通ることはありません。
- **キーのバックアップ。** `mpstudio key backup` はページを開き、そこでバックアップ用のパスフレーズを設定すると、暗号化されたバックアップがブラウザーにダウンロードされます（ターミナルで `mpstudio key export <file>` を実行しても構いません）。これはあなた自身の作業です。エージェントはパスフレーズもファイルも受け取りません。エクスポート完了ページにも「キーをバックアップ」ボタンがあり、キーにパスフレーズがないあいだは「パスフレーズを設定」もあります。キーを失うと、共有済みのゲームを同じ作者として更新できなくなります。
- **公開。** Studio はアップロードしません。`.mpsg` を公開サービス（たとえば MotionPad Plaza）に自分でアップロードするか、`pair` を使って MotionPad Play の入った Android スマートフォンで試してください。

<p align="center"><img src="media/person-steps.jpg" alt="Studio が人のために開く三つのページ。QR コードのスキャンページ、パスフレーズのページ、次の二つの道を示す完了ページ（サンプルの値）" width="100%"></p>

エージェントもキーの操作（`key protect`、`key unprotect`、`key backup`、`key import`、`keygen --force`）を始められます。そのとき Studio はページを開き、あなたがパスフレーズの入力、バックアップファイルの選択、確認を行い、エージェントは結果だけを受け取ります。自分のターミナルで実行すれば、同じコマンドがターミナルで尋ねます。`CI` 環境変数が設定されていると、これらの操作と、ページで人を待つほかの操作はすぐに拒否されます。一つのパスフレーズで複数のゲームに署名するには `mpstudio export <dir> <dir>...`（または MCP ツール `export_many`）を実行します。一つのページにすべてのゲームが並び、尋ねるのは一度だけです。

## コマンド

| コマンド | 内容 |
|---|---|
| `create` · `build` · `clean` | テンプレートから新規プロジェクト。`dist/` へのバンドル（または Godot の書き出し）。ビルド成果物の削除。 |
| `preview` · `playtest` | ブラウザで遊ぶ。ヘッドレスで 1 回試遊してスクリーンショット（`--shots` で状態を指定）。 |
| `check` · `verify` · `review` | 検査一式。取り込み側のルールでパッケージを読む。レビューレポートの読み取り。 |
| `status` · `doctor` · `tags` · `listing` · `history` | プロジェクトの状況。このコンピューター。タグ一覧。掲載文の下書き。記録された書き出し。 |
| `video` | 掲載用のプレビュー動画。コンピューターのプレイヤーを録画する、プレビューのボタンで自分が遊んだ 10 秒を残す、または複数の場面をつないでタイトルを入れる、のどれかで作ります。 |
| `export` · `pair` | 署名済みパッケージ。スマートフォンへ一度だけ提供。人が必要なときはページが開きます。 |
| `keygen` · `key` | 作者キー。`key backup`、`protect`、`unprotect`、`export`、`import` はターミナルでは直接尋ね、エージェントが実行するとページを開きます。 |
| `dashboard` · `mcp` | 読み取り専用ページ。stdio の MCP サーバー。 |
| `init` · `skill` | フォルダーをスキルにつなぐ（`--mcp` で MCP サーバーも）。スキルを表示する。 |

すべてのオプション、終了コード、制限は [docs/commands.md](../docs/commands.md) にあります。

## AI エージェントと使う

- **スキル**（`skills/`）：エージェントが `mpstudio skill <名前>` で読む平文のファイルで、入口は `motionpad-game` です。設計、すでにあるゲームの持ち込み、画面の見た目、各技術スタック、音、試遊と検査、書き出しを扱い、各手順でどのツールを使うかを示します。プラグインの有無にかかわらず使えます。
- **MCP**（`src/mcp/`）：同じツールを stdio で提供し、`export`、`pair`、`dashboard`、`keygen`、`key_show`、`init`、`skill` を含みます。`mpstudio init --mcp` でゲームのフォルダーに追加できます。人が必要なツールは `waiting-for-person` と答え、あなたが終わったと言ったら、エージェントが `handoff_status` を呼びます。[docs/mcp.md](../docs/mcp.md) を参照してください。
- **あなたのコンピューターでコマンドを実行できない AI**（チャット、またはシェルが別の場所にあるデスクトップアプリ）は、あなたのコンピューターで動く MCP サーバーを通して作業できます。[その AI 向けのページ](../skills/motionpad-game/references/no-shell.md)に、Claude デスクトップアプリへの一度だけの接続方法と、サーバーを使えないときにダブルクリックで動く三つのスクリプトがあります。このページを AI に渡してください。
- **プラグイン**（`plugin/`）：両方をまとめて Claude Code と Codex 向けに提供します。「インストール」にあるそれぞれ 2 行のコマンドで入れるか、clone から読み込みます。

プロジェクトは信頼された入力です。ビルドするとそのスクリプトが実行されます。自分で書いていない、読んでいないプロジェクトにエージェントを向けないでください。

## サンプル

[`examples/`](../examples/README.md) に完成したゲームが五つあり、それぞれ専用の README（エージェントへの指示の例を、README 用に書き直して載せています）と `DESIGN-CHOICES.md` があります。`mpstudio build examples/<name>` でビルドできます。五つとも [MotionPad Plaza](https://motionpad-plaza.genius-gh.com/) で公開されていて、ゲームのページではブラウザで動き、キーボードがマットの代わりになります。足でマットを踏んで遊ぶには、Plaza のゲームをスマートフォンで遊ぶアプリ MotionPad Play を使ってください（[Google Play](https://play.google.com/store/apps/details?id=com.geniusholdings.motionpad.play)、[App Store](https://apps.apple.com/app/id6847628737)）。

<table>
<tr>
<td width="33%"><a href="../examples/neon-grid/"><img src="media/example-neon-grid.jpg" alt="ネオングリッド：9 マスのうち光ったマスにリングが縮まる" width="100%"></a><br><b>Neon Grid</b>：9 マスを使う 1 人用リズムゲーム（three.js）。<br><a href="https://motionpad-plaza.genius-gh.com/games/u3seyx2bmlorwgrglyj7obngev">Plaza で試す</a></td>
<td width="33%"><a href="../examples/water-slide/"><img src="media/example-water-slide.jpg" alt="ウォータースライダー：スライダー上の浮き輪のそばに立つ 2 人のプレイヤー" width="100%"></a><br><b>Water Slide</b>：2〜4 人で一つの浮き輪を押す（three.js）。<br><a href="https://motionpad-plaza.genius-gh.com/games/vt4st5dndmtvojqqriuocspdde">Plaza で試す</a></td>
<td width="33%"><a href="../examples/lantern-trail/"><img src="media/example-lantern-trail.jpg" alt="ランタン・トレイル：夜の森にいる 2 人のヒーロー" width="100%"></a><br><b>Lantern Trail</b>：協力型の横スクロール（WebGL 2D）。<br><a href="https://motionpad-plaza.genius-gh.com/games/ccj42vlsfpu7ulomi2xds2kiyi">Plaza で試す</a></td>
</tr>
<tr>
<td width="33%"><a href="../examples/lava-hop/"><img src="media/example-lava-hop.jpg" alt="ラバ・ホップ：難易度と盤面の大きさを選ぶ" width="100%"></a><br><b>Lava Hop</b>：割れていく石板を跳び渡る（Godot 4）。<br><a href="https://motionpad-plaza.genius-gh.com/games/giejvqlskhm6tqgxl2up2bwxbt">Plaza で試す</a></td>
<td width="33%"><a href="../examples/pedal-pals/"><img src="media/example-pedal-pals.jpg" alt="ペダル・パルズ：カートレースのコースを選ぶ" width="100%"></a><br><b>Pedal Pals</b>：左右の足を交互に踏んでカートをこぐ（Godot 4）。<br><a href="https://motionpad-plaza.genius-gh.com/games/pco6avod7u3rh23cehju5rpi2b">Plaza で試す</a></td>
<td width="33%"></td>
</tr>
</table>

## ドキュメント

| ページ | 内容 |
|---|---|
| [docs/commands.md](../docs/commands.md) | すべてのコマンド、オプション、制限、終了コード |
| [docs/game-package.md](../docs/game-package.md) | パッケージ、マット、レイアウト、`game.json` の人数 |
| [docs/mcp.md](../docs/mcp.md) | MCP サーバーと waiting-for-person の流れ |
| [docs/security.md](../docs/security.md) | Studio が守るもの、守らないもの |
| [docs/keys.md](../docs/keys.md) | 作者キー、パスフレーズ、バックアップ、ロック |
| [docs/tags-and-listing.md](../docs/tags-and-listing.md) | タグ、掲載文の下書き、書き出し履歴 |
| [docs/review-report.md](../docs/review-report.md) | レビューレポートファイルの形式（提案） |
| [skills/README.md](../skills/README.md) · [plugin/README.md](../plugin/README.md) · [examples/README.md](../examples/README.md) | スキル、プラグイン、サンプル |

<p align="center"><img src="media/dashboard.jpg" alt="ダッシュボード：プロジェクトの概要と次にすること" width="80%"></p>

## セキュリティ

- 書き出しはまずビルドと検査を行い、検査したバイト列そのものに署名します。作者キーはホームフォルダーにあり、プロジェクトには入りません。
- パスフレーズのないキーは、あなたとして動くあらゆるプログラム（エージェントを含む）が使えます。署名に必ずあなたを通したいなら、`mpstudio key protect` でパスフレーズを付けてください。
- Studio はアップロードしません。ペアリングは平文の HTTP なので、信頼できるネットワークで使ってください。詳細と限界は [docs/security.md](../docs/security.md)、問題の報告は [SECURITY.md](../SECURITY.md) へ。

## コントリビュート

バグ報告とプルリクエストを歓迎します。[CONTRIBUTING.md](../CONTRIBUTING.md)（テストの階層、公開内容の検査）と[行動規範](../CODE_OF_CONDUCT.md)を参照してください。変更点は [CHANGELOG.md](../CHANGELOG.md) にあります。

## ライセンス

MotionPad Studio は Apache License 2.0 のオープンソースで、商用利用できます。マットのセンシングと伝送の技術は含まれず、その技術についての権利も許諾しません。その技術は Genius Holdings Co., Ltd. Taiwan Branch の特許で保護されています。マット、そのファームウェア、MotionPad アプリはそれぞれの規約に従い、リバースエンジニアリングは認められていません。ライセンスは「MotionPad」という名称の使用を許諾しませんが、あなたの作品が MotionPad と互換であると表示することはできます。[LICENSE](../LICENSE)、[NOTICE](../NOTICE)、[THIRD_PARTY.md](../THIRD_PARTY.md) を参照してください。
