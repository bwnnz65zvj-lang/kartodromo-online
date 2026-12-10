# Kartódromo de São Roque — Multiplayer online

Este pacote tem o jogo (`public/index.html`) e o servidor que liga os pilotos (`server.js`).

## Como colocar no Render

1. Crie um repositório no GitHub e envie **todos os arquivos desta pasta** (menos `node_modules`, se aparecer).
2. No Render: **New → Web Service** e escolha o repositório.
3. Preencha:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Plano:** Free serve
4. Clique em **Deploy**. No fim aparece um link tipo `https://kartodromo-online.onrender.com`.
   Esse link é o jogo — é só mandar para os amigos.

(Também dá para usar **New → Blueprint**: o arquivo `render.yaml` já tem tudo configurado.)

## Como jogar online

1. Abra o link do Render, toque em **Multiplayer online**, digite seu nome e **Criar sala**.
2. Mande o convite (botão **WhatsApp** ou **Copiar convite**). Quem abrir o link entra direto na sala.
3. Quem criou a sala é o anfitrião: escolhe voltas e clima e toca em **Largar!**
4. Até 5 pilotos por sala. No fim da corrida, **Voltar à sala** para correr de novo.

A fase (Original ou Noturna) é a que estava escolhida quando a sala foi criada.

## Observações

- No plano gratuito o Render "dorme" depois de uns 15 minutos sem uso; a primeira conexão pode levar até 1 minuto.
- O modo sozinho (contra os 4 karts do computador) continua igual no botão **Jogar**.
- Se for abrir o HTML fora do servidor (arquivo solto), edite em `MP_SERVER_URL` o endereço `wss://SEU-LINK.onrender.com`. Pelo link do Render não precisa mexer em nada.
