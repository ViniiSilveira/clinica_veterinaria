# Sistema de Gestão de Clínica Veterinária

Projeto adaptado do arquivo-base de oficina para o DER da clínica veterinária: `usuario`, `tutor`, `pet` e `agendamento`.

## Requisitos
- Node.js 22.13 ou superior
- MySQL 8 ou compatível

## 1. Criar o banco
1. Abra o MySQL Workbench.
2. Abra e execute o arquivo `clinica_veterinaria.sql`.
3. O banco `clinica_veterinaria` e as quatro tabelas serão criados.

O servidor também executa esse SQL ao iniciar, portanto o banco/tabelas são criados automaticamente se o usuário MySQL tiver permissão para isso.

## 2. Configurar conexão
Edite `sistema/.env` com os dados do seu MySQL:

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=sua_senha_do_mysql
DB_DATABASE=clinica_veterinaria
PORT=3000
```

Se o MySQL não tiver senha para o usuário local `root`, deixe `DB_PASSWORD=` vazio.

## 3. Instalar e iniciar
No terminal, entre na pasta `sistema` e execute:

```bash
npm install
npm start
```

Acesse `http://localhost:3000` no navegador.

## Primeiro acesso
- E-mail: `admin@clinica.local`
- Senha: `Clinica@123`

A conta de demonstração é criada automaticamente se ainda não existir. Altere a senha antes de usar o sistema em ambiente real.

## Fluxo recomendado
1. Cadastre um tutor.
2. Cadastre o pet e selecione o tutor responsável.
3. Cadastre o agendamento e selecione o pet.

O CPF do tutor é criptografado no banco com AES-256-GCM. A aplicação o descriptografa para exibição após o login; no MySQL Workbench, o valor aparecerá como texto cifrado. Na primeira inicialização, CPFs já existentes em texto simples são migrados automaticamente.

## Observações sobre o DER
- `pet.id_tutor` é FK obrigatória para `tutor.id_tutor`.
- `agendamento.id_pet` é FK obrigatória para `pet.id_pet`.
- A exclusão de tutor com pets vinculados e de pet com agendamentos vinculados é bloqueada pelo banco, preservando os relacionamentos.
- O CPF é armazenado criptografado na coluna `tutor.cpf`; a aplicação migra automaticamente uma coluna antiga chamada `campo` para `cpf`.
- O nome do pet foi definido como `VARCHAR(100)` para permitir nomes maiores que 10 caracteres.
- `usuario` é usado para autenticação e permanece independente das outras entidades, conforme o DER.

## Segurança e arquivos locais
O servidor cria `.chaves.json` na pasta raiz do projeto na primeira execução. Esse arquivo contém as chaves locais de assinatura dos tokens e de criptografia dos CPFs. Não o compartilhe nem o apague depois de começar a usar o sistema: os tokens atuais deixarão de ser válidos e os CPFs criptografados não poderão ser recuperados sem essa chave. Mantenha uma cópia de segurança protegida desse arquivo.
