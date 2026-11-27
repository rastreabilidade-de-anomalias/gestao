# Transport Intelligence — Torre de Controle do Transporte Fretado (ROTA TN)

Sistema de apoio à decisão para dimensionar e otimizar as rotas de transporte fretado (escopo inicial: **TN**, com influência das **ROP**). Ele segue as seis perguntas do projeto:

**Demanda → Capacidade → Ineficiência → Compatibilidade → Otimização → Economia**

## Privacidade

- O repositório guarda **só o código**. Nenhum dado vai para o GitHub nem para servidores.
- As planilhas são lidas **no navegador** e salvas no próprio aparelho (IndexedDB).
- Na importação, colunas de **nome, CPF, matrícula, RG, telefone, e-mail, nascimento e endereço residencial são descartadas** e nunca ficam salvas.
- O app trabalha só com **ID do usuário**. Esse ID pode vir pronto na planilha, ser digitado à mão, ser sequencial (P-00001) ou ser **pseudônimo**: gerado a partir da matrícula com uma chave secreta (SHA-256). Nesse último caso a matrícula não é salva. Com a mesma chave, o ID sai sempre igual nas próximas importações.
- **Nunca suba planilhas, backups (.json) ou exportações para o repositório.**

## Publicar no GitHub Pages

1. Crie um repositório (pode ser privado, se o seu plano permitir Pages privado).
2. Envie **o conteúdo desta pasta** para a raiz do repositório: `index.html`, `tests.html`, `css/`, `js/`, `modelos/` e `.nojekyll`.
3. Vá em **Settings → Pages → Build and deployment → Deploy from a branch → main / (root)** e salve.
4. Abra o endereço `https://SEU-USUARIO.github.io/NOME-DO-REPO/`.

O navegador precisa de internet para carregar duas bibliotecas públicas (SheetJS para planilhas e Leaflet/OpenStreetMap para o mapa). Os seus dados não trafegam por elas.

## Como usar

1. **Dados e importação**: suba quantas planilhas quiser (cadastro, rotograma, ocupação, frota, coordenadas). O app detecta o cabeçalho e sugere o mapeamento das colunas. Você confere e ajusta. Cada importação vira uma **fonte** rastreável, e você pode somar ou substituir dados. Também dá para adicionar IDs manualmente.
2. **Parâmetros e escala**: confirme a **data de referência** da escala 2×2, os horários, os feriados, a capacidade (48 lugares → 45 úteis com teto de 95%) e as regras ROP→TN.
3. Siga o menu de **01 a 06**.
4. Faça **Backup** com frequência. Limpar o cache do navegador apaga os dados.

## Telas (menu)

1. **Visão geral**: 12 indicadores clicáveis, painel das 6 perguntas (resultado, qualidade, pendências, próxima ação) e gráficos (turma, horário, ocupação por rota, semana × FDS, evolução, território, rankings).
2. **Base de dados**: importação com arrastar e soltar, várias planilhas (cadastro, rotograma, ocupação/embarques, frota, custos, coordenadas), mapeamento automático e manual, validação de tipos, confirmação antes de substituir, **versões com restauração**, download do original (sem colunas sensíveis), tabelas editáveis (passageiros, rotas, paradas, pontos, veículos, escalas, viagens, embarques, custos, status, fontes) e **fichas** de rota e de passageiro.
3. **Qualidade dos dados**: Confirmado / Provável / Pendente / Inconsistente / Excluído, 20 tipos de problema e comparação antes × depois dos filtros.
4. **Escalas**: calendário anual 2×2. Ao clicar numa data, mostra quem entra e quem retorna às 07h e 19h e a demanda TN e ROP do dia. Também mostra as turmas do mês.
5. **Demanda**: matriz por cenário × horário, por turma, por data específica, todas as viagens e transições. Clicar numa célula mostra os registros de origem.
6. **Capacidade**: frota por rota e viagem, com frota mista (capacidades diferentes por veículo).
7. **Eficiência e alertas**: alertas automáticos (cenário, demanda, capacidade, déficit, rotas compatíveis, ação, confiança), 5 faixas de ocupação, mapas de calor rota × turma e rota × horário, Pareto, pior dia do ciclo e risco de lotação.
8. **Território**: mapa com camadas (paradas, pessoas, grupos lat/long, calor, proposta de cenário) e filtro por turma; matriz textual bairro × rota; corredores compartilhados; cobertura; agrupamento de paradas.
9. **Compatibilidade**: índice 0–100 com pesos configuráveis e **restrições obrigatórias separadas** (pares bloqueados não são recomendados); comparativo de duas rotas; matriz de absorção.
10. **Integração ROP × TN**: matriz, migração no fim de semana, ROP → TN e TN ← ROP, rotas mais impactadas.
11. **Simulador**: transferência por rota, turma, sentido, dias (todos/úteis/FDS), ponto físico, quantidade ou IDs; frota por rota; antes × depois; **checagem de conservação da demanda** e restrições violadas; salvar, duplicar, comparar e excluir cenários. A base só muda com “Aplicar à base”.
12. **Otimização e recomendações**: partição **exata** das rotas por programação dinâmica (modelo simplificado de capacidade e atribuição), frota mínima matemática × viável, motor de recomendações em 12 passos (nada é aplicado sem aprovação).
13. **Financeiro**: cobrança por veículo, disponibilidade, viagem, km ou mista; parcela fixa; % evitável; economia mensal, anual e acumulada; payback; ROI; sensibilidade.
14. **Plano de ação**: A3, 5W2H e PDCA, com ações geradas a partir de alertas e recomendações.
15. **Relatórios**: 10 tipos, com data, versão das bases, filtros, premissas, fórmulas e limitações. Exporta em PDF (imprimir), Excel e CSV.
16. **Configurações**: escala, regras, faixas, pesos, limites e otimização.

Há também a **matriz mestre de decisão** (por rota ou rota × cenário × horário), o inventário de dados e o histórico de alterações.

**Filtros globais** (barra superior): grupo, rota, período, turma, grupo de escala, tipo de dia, horário, sentido, cenário e status cadastral.

**Modo demonstração**: o seletor no topo cria um projeto separado com dados fictícios, marcado em laranja. Ele nunca se mistura com os dados importados.

## Testes

Abra `tests.html` (no GitHub Pages: `…/tests.html`). São 24 testes: escala 2×2, sincronização AC/BD, mudança de grupo, turno noturno, sexta → sábado, domingo → segunda, migração ROP/TN, exceções, feriado, deduplicação, capacidade de 45, frota mista, ocupação e déficit, conservação na realocação, simulação sem alterar a base, limites, comparação de cenários, otimização, financeiro e importação/pseudonimização. Os testes rodam em memória e não tocam nos seus dados.

## Limitações conhecidas

- Sem login nem perfis, por decisão do projeto: os dados ficam só no aparelho.
- Sem servidor (FastAPI/PostgreSQL/OR-Tools). A otimização é exata apenas para o modelo simplificado. Não faz roteirização CVRP/VRPTW porque não há trajetos e tempos reais.
- Distâncias são em linha reta. O app não geocodifica endereços (não envia dados a serviços externos).

## Regras implementadas

- Escala 2×2: A/C e B/D alternam a cada 2 dias. A e B fazem 07h–19h; C e D fazem 19h–07h.
- O retorno das 07h é da turma noturna que **entrou às 19h do dia anterior**.
- No fim de semana (e no feriado, se configurado), colaboradores **de turno** com ida ROP e retorno TN fazem a **ida pela TN**. Administrativos não entram nessa regra.
- Capacidade útil = piso(capacidade × teto). Ocupação global = Σ passageiros ÷ Σ assentos.
- Frota mínima por viagem = teto(demanda ÷ capacidade útil por veículo).
- Tudo que é premissa (frota, data da escala, taxa de utilização) aparece marcado como hipótese.

## Modelos de planilha

A pasta `modelos/` traz CSVs de exemplo, que também podem ser baixados dentro do app. Os nomes de coluna são flexíveis: o mapeamento é feito na importação.

## Estrutura

```
index.html        interface
css/style.css     visual
js/util.js        utilitários (normalização de endereço, datas, estatística)
js/store.js       armazenamento local, projetos, backup, histórico
js/importer.js    importação, mapeamento e bloqueio de colunas sensíveis
js/engine.js      escala, demanda, capacidade, eficiência, território, simulação
js/engine2.js     restrições, alertas, otimização exata, recomendações, financeiro, qualidade
js/demo.js        base demonstrativa (fictícia)
js/views3.js      telas da torre de controle (v2)
js/tests.js       testes automatizados (tests.html)
js/app.js         navegação e componentes
js/views1.js      telas de dados, parâmetros, demanda e capacidade
js/views2.js      telas de eficiência, território, simulação, financeiro e gestão
```
