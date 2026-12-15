# Axylendar

Calendário para Windows com um assistente animado: o **Axy**, um axolote que anda pelo calendário, comenta o teu dia e dá-te as boas-vindas à meia-noite.

## Arquitetura

| Camada | Tecnologia | Responsabilidade |
| --- | --- | --- |
| Aplicação desktop | **Electron** | Janela, bandeja, arranque com o Windows, notificações nativas |
| Interface | **React + TypeScript + Vite** | Calendário, agenda, assistente, formulários |
| Personagem | SVG + CSS animado | `components/mascot/Mascot.tsx` (substituível) |
| Dados | Ficheiro JSON com escrita atómica | `src/main/store.ts` (interface `Repository`) |

Porquê Electron e não Tauri: o código de interface e do processo principal é todo TypeScript, as notificações nativas do Windows, a bandeja e o arranque com o sistema são APIs maduras e não é preciso instalar Rust. Tauri continua a ser possível no futuro, porque a interface só conhece a API definida em `src/shared/ipc.ts`.

```
src/
  shared/      lógica pura (datas, mensagens do assistente, lembretes) — testada
  main/        processo principal: store, agendador, notificações, bandeja, janelas
  preload/     ponte segura (contextIsolation) → window.axylendar
  renderer/    interface React
tests/         testes automáticos (node:test)
```

### Como funcionam as partes críticas

- **Mudança à meia-noite**: o relógio da interface (`hooks/useClock.ts`) agenda um temporizador exato para as 00:00 locais e volta a verificar quando a janela fica visível/em foco e quando o computador acorda da suspensão. O processo principal faz a mesma deteção e regista as boas-vindas na área de notificações. Usa sempre a hora e o fuso horário do dispositivo.
- **Lembretes e notificações nativas**: o agendador do processo principal (`main/scheduler.ts`) corre a cada 15 s, mesmo com a janela minimizada ou escondida na bandeja. Cada aviso é mostrado uma só vez (guardado em disco) e, se o computador estiver em suspensão à hora do aviso, é mostrado ao acordar — desde que o compromisso ainda não tenha começado.
- **Datas**: os compromissos guardam a data (`YYYY-MM-DD`) e a hora (`HH:mm`) como "hora de parede", por isso nunca se deslocam com fusos ou mudanças de hora.
- **Persistência**: `%APPDATA%\Axylendar\axylendar-data.json`, com escrita atómica, cópia `.bak` e recuperação se o ficheiro estiver corrompido.

## Testar no Windows

Requisitos: Node.js 22 (LTS).

```bash
npm install
npm run dev        # janela de desenvolvimento com recarregamento
npm test           # testes automáticos
npm run dist       # gera o instalador em release/Axylendar-Setup-0.1.0.exe
```

### Testar via GitHub (sem instalar nada)

1. Cria um repositório e envia estes ficheiros.
2. O workflow `.github/workflows/build-windows.yml` corre os testes e gera o instalador.
3. Em **Actions → Build Windows**, descarrega o artefacto `Axylendar-Windows` e instala o `.exe`.

> Nota: como não existe `package-lock.json`, o workflow usa `npm install`. Depois da primeira execução local podes fazer commit do `package-lock.json` e trocar para `npm ci`.

## O Axy na barra de tarefas

Uma janela transparente, sem moldura e sempre visível, com a largura do ecrã principal e encostada ao fundo da área de trabalho (mesmo por cima da barra de tarefas). Corre a mesma interface na rota `#/mascot` (`DesktopPet.tsx`).

- **Passeia** de um lado para o outro, **acena**, **pensa** e faz sonecas **deitado** durante o dia; entre as 23:00 e as 07:00 fica a dormir deitado.
- **Clique** no Axy: diz qual é o próximo compromisso (e acorda-o se estiver a dormir). **Duplo clique** ou clique no balão: abre a janela principal. **Botão direito**: abrir a aplicação ou esconder o Axy.
- **Avisos**: quando um lembrete dispara, o Axy pára, salta e mostra o aviso no balão (além da notificação do Windows).
- A janela deixa passar os cliques para o que estiver por baixo; só captura o rato quando está sobre o Axy ou o balão.
- Ligar/desligar: Definições → *Axy no ambiente de trabalho*, ou menu da bandeja. Funciona no ecrã principal e mesmo com a janela principal escondida na bandeja.
- A comportamento está em `DesktopPet.tsx` (função `decideRef`) e as poses em `Mascot.tsx` (`pose`, `facing`).

## Notas de utilização

- **Fechar a janela** mantém a aplicação na bandeja para continuares a receber avisos (podes desligar nas Definições). Para sair: botão direito no ícone da bandeja → *Sair*.
- **Iniciar com o Windows** (Definições): arranca escondido na bandeja.
- À meia-noite não é mostrada uma notificação nativa (para não acordar ninguém); as boas-vindas aparecem na aplicação e na área de notificações.
- Em desenvolvimento, `window.__axylendarDebug.jumpToMidnight()` na consola salta para 3 s antes da meia-noite, para veres a transição.

## Evolução prevista

- **SQLite**: implementar `Repository` (`main/store.ts`) com `better-sqlite3` ou `node:sqlite`; nada mais muda.
- **Sincronização entre dispositivos**: a interface só fala com `window.axylendar`; basta trocar o `Repository` por um cliente remoto.
- **Personagem 3D**: substituir `Mascot.tsx` mantendo as props `mood`, `size`, `variant` (três.js, Rive ou Lottie).
- **macOS**: `electron-builder.yml` já tem o alvo `mac`; falta apenas o ícone `.icns` e a assinatura.

## Axy em 3D

O Axy é um modelo **3D construído em código** com [three.js](https://threejs.org) (sem ficheiros externos): corpo, cabeça,
guelras em leque, braços, pernas e cauda articulada, com materiais "plasticina" e sombra suave.

- `src/renderer/components/mascot/Mascot3D.tsx` – modelo, luzes e animação (olhos/cabeça a seguir o rato, corpo que se vira,
  andar, deitar, acenar, celebrar, travessuras).
- `src/renderer/components/mascot/Mascot.tsx` – componente usado pela aplicação; usa o 3D e, se o WebGL falhar, o desenho 2D (SVG).
- `src/shared/personality.ts` – lógica pura e testada: necessidades (energia, fome, sono) que variam ao longo do dia,
  escolha de travessuras (dançar, espirrar, tropeçar, perseguir a cauda, ficar a olhar para o vazio, adormecer de repente,
  espreguiçar, espreitar) e comentários (hora do dia, dia da semana, muitos compromissos, inactividade).
- `src/renderer/cursorBus.ts` + `main/windows.ts` – a janela do Axy na barra de tarefas deixa passar o rato, por isso o processo
  principal lê o cursor do sistema (~16 vezes por segundo) e envia-o para o Axy poder segui-lo com os olhos.
  Se o rato passar muito depressa perto dele, leva um susto.

Nota: o modelo foi escrito sem poder ser visto num ecrã; ajustes de proporções/cores estão no início de `Mascot3D.tsx` (`C`) e em `buildAxy()`.

### Barra de tarefas que se esconde automaticamente

O Axy detecta se a barra do Windows se esconde sozinha (a área de trabalho ocupa o ecrã inteiro). Nesse caso anda no fundo do ecrã;
quando o rato encosta ao fundo e a barra aparece, dá um salto e fica **por cima** dela; quando a barra desaparece, "cai um degrau".
Com a barra sempre visível, anda sobre ela. A altura assumida da barra escondida é 48 px (`DEFAULT_TASKBAR_HEIGHT` em `main/windows.ts`).

Ajuste da altura do Axy sobre a barra: constante `FOOT_OFFSET` no topo de `src/renderer/DesktopPet.tsx` (px; positivo baixa, negativo sobe).

### Dormir

Entre as 20h00 e as 07h00 (`NIGHT_START_HOUR`/`NIGHT_END_HOUR` em `src/shared/config.ts`) o Axy vira-se de costas, tira uma caminha, pousa-a
no chão e deita-se nela de barriga para cima, com almofada e cobertor (`pose="bed"` em `Mascot3D.tsx`). De dia só faz sonecas curtas
sentado (travessura `suddenNap`). No calendário (janela principal) fica de pé com os olhos fechados.

### Comportamento do Axy na barra de tarefas (fase 1 das novidades)

- Mais pequeno (52 px). Já **não segue o rato**; só reage quando o cursor passa por cima (encolhe-se e fica atento).
- De dia, 1–2 vezes por dia, **desaparece 1–2 horas** pelo lado do ecrã e volta a entrar a andar (não sai se houver compromisso nos próximos 90 min; volta de imediato se houver um aviso).
- A **espreitar**: sai do ecrã e volta só com a cabeça à vista, pelo lado.
- Compromisso a aproximar-se (hoje): ≤30 min anda mais depressa; ≤10 min entra em pânico (guelras a tremer, gota de suor); ≤5 min leva um **cronómetro às costas**.
- Tarefa marcada como feita: salto mortal, confetes minúsculos ou chapéu de festa (à sorte).
- Cliques seguidos (4 em ~2 s): fica tonto (estrelinhas) ou finge que desmaia.
- Acessório da estação (`seasonOf` em `shared/personality.ts`): óculos de sol (21/6–22/9), cachecol (23/9–20/12), gorro (21/12–19/3), botas (20/3–20/6).
- As acções características de cada estação (castelo de areia, boneco de neve, folhas…) ficam para a fase 2.

### Laboratório do Axy

Em **Definições → Laboratório do Axy** há botões para experimentar cada animação (travessuras, reações, espreitar, desaparecer, dormir, urgência de um compromisso e a estação do ano). Os comandos viajam por IPC (`PetCommand` em `shared/ipc.ts`) até à janela do Axy, por isso o “Axy no ambiente de trabalho” tem de estar ligado.
