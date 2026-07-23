# Leitor PDF em Voz — PWA

Aplicativo web instalável para abrir PDFs digitais e escaneados, reconhecer texto e ler em português.

## Publicar no GitHub Pages

1. Crie um repositório novo no GitHub.
2. Envie todos os arquivos desta pasta para a raiz do repositório.
3. Abra **Settings > Pages**.
4. Em **Build and deployment**, selecione **Deploy from a branch**.
5. Escolha a branch **main**, pasta **/(root)** e clique em **Save**.
6. Aguarde o GitHub mostrar o endereço publicado.

## Recursos

- PDF.js: exibição e extração de texto de PDFs digitais.
- Tesseract.js: OCR de páginas escaneadas.
- Speech Synthesis: leitura em português usando a voz do aparelho.
- PWA: instalação pela opção “Adicionar à tela inicial” do navegador.

## Observações

- A primeira abertura precisa de internet para carregar PDF.js e o modelo de OCR.
- Depois do primeiro uso, o navegador tentará guardar os arquivos necessários.
- A qualidade do OCR depende da resolução e nitidez do documento.
- PDFs protegidos por senha podem não abrir.
- O processamento acontece no navegador; o aplicativo não envia o PDF para um servidor próprio.
