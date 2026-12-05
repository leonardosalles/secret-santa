# Amigo Secreto

Use PNPM 10.33.3 e configure as variáveis Firebase da `.env.example` na `.env.local`.

```sh
pnpm install
pnpm run dev
```

## Modo teste

Defina `NEXT_PUBLIC_TEST_MODE=true` na `.env.local` e reinicie o servidor. Os dois sorteios ficam liberados antes de 05/12 e podem ser repetidos. O app continua lendo os participantes reais, mas não grava sorteios, preferências ou senhas no Firebase. Os resultados de teste ficam apenas na memória da página e somem ao recarregar.

Para voltar ao modo normal, use `NEXT_PUBLIC_TEST_MODE=false`. Em produção, refaça o build após alterar a variável, pois variáveis `NEXT_PUBLIC_*` são incorporadas ao código do navegador.

## Histórico de quem começa

No modo normal, cada sorteio cria um documento em `editions/{NEXT_PUBLIC_APP_YEAR}/starterDraws/{id}`, sem sobrescrever os anteriores. Ele contém o ano, ID e nome do participante, avatar, autor (`drawnBy`) e data do servidor (`createdAt`). A página recupera o registro mais recente da edição ao abrir.

As regras do Firestore precisam permitir a leitura e criação desses registros para o acesso utilizado pelo app. O histórico usa o mesmo banco configurado em `NEXT_PUBLIC_FIREBASE_DATABASE_ID` (padrão: `(default)`).

O ano da edição é definido por `NEXT_PUBLIC_APP_YEAR`. Fora do modo teste, os sorteios abrem em 05/12 desse ano, às 00h de Brasília.

## Verificação

```sh
pnpm run test
pnpm run lint
pnpm exec tsc --noEmit
pnpm run build
```

## Sorteio do amigo secreto

Cada participante clica para sortear apenas o próprio amigo secreto. A transação lê os resultados existentes para evitar destinatários repetidos, mas grava somente `users/{id}.picked` de quem clicou. Nenhum par dos demais participantes é gerado ou reservado. Clicar novamente reutiliza o resultado existente.

O sorteio respeita as restrições configuradas e verifica se ainda é possível completar os cliques futuros sem deixar alguém preso com o próprio nome. Cliques simultâneos são protegidos pela transação do Firestore. Não depende de chaves ou login dos demais participantes, nem de marcador de edição.

Os resultados ficam em texto no Firestore: quem tem acesso direto ao banco pode ler os pares. Senhas continuam como hash. Resultados antigos cifrados do próprio participante ainda podem ser abertos pela senha original; resultados cifrados de terceiros bloqueiam novos sorteios porque não permitem identificar destinatários já usados.

As regras do Firestore precisam permitir a leitura dos participantes e a atualização de `picked` de quem clicou. No modo teste, nada é gravado.

## Equipes da gincana

O cartão “A turma virou competição” abre a seleção de jogadores. Informe o número de jogadores por equipe. Cada jogador entra exatamente uma vez; os times são preenchidos até esse tamanho e a última equipe fica com os participantes restantes. Quando sobra apenas uma pessoa e já existe um time completo, ela entra nesse último time, que fica com um jogador a mais. Por exemplo, 15 jogadores com limite de 4 formam equipes de 4, 4, 4 e 3; 13 jogadores formam equipes de 4, 4 e 5. As equipes seguem a sequência Alfa, Beta, Gama, Delta, Épsilon, Zeta, Eta e Teta, com cores próprias e brasões de letras gregas. Os integrantes são embaralhados a cada sorteio.

Cada geração cria um documento em `editions/{NEXT_PUBLIC_APP_YEAR}/teamDraws/{id}` com `teams` (nome, cor, brasão, IDs e nomes dos jogadores), `playersPerTeam`, `drawnBy`, `year` e `createdAt` do servidor. A modal recupera o resultado mais recente e permite novos sorteios sem apagar os anteriores. As regras do Firestore precisam permitir leitura e criação nessa coleção. Nenhum dado de amigo secreto é copiado para os times.

A gincana pode ser preparada antes da liberação do amigo secreto. Em modo teste, os resultados ficam apenas na sessão e nenhuma escrita é enviada ao Firebase.
