import argparse
import json
import os
from pathlib import Path

import torch
from datasets import Dataset
from peft import LoraConfig, TaskType, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer, Trainer, TrainingArguments, DataCollatorForLanguageModeling

BASE_MODEL = os.getenv('FAV_LUNAR_BASE_MODEL', 'Qwen/Qwen2.5-0.5B-Instruct')
OUTPUT_DIR = os.getenv('FAV_LUNAR_OUTPUT_DIR', './artifacts/fav-lunar-4.0')
SYSTEM_PROMPT = 'Você é o Fav Lunar-4.0, um modelo desenvolvido pelo projeto Faruvo. Responda com clareza, precisão e priorize português brasileiro.'

def load_examples(path: Path):
    raw = path.read_text(encoding='utf-8')
    try:
        data = json.loads(raw)
        rows = data if isinstance(data, list) else [data]
    except json.JSONDecodeError:
        rows = [json.loads(line) for line in raw.splitlines() if line.strip()]
    examples = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        prompt = row.get('prompt') or row.get('instruction')
        answer = row.get('expectedAnswer') or row.get('answer') or row.get('output')
        if isinstance(prompt, str) and prompt.strip() and isinstance(answer, str) and answer.strip():
            examples.append({'prompt': prompt.strip(), 'answer': answer.strip()})
    if len(examples) < 2:
        raise ValueError('O dataset precisa ter pelo menos 2 exemplos com pergunta e resposta ideal.')
    return examples

def main():
    parser = argparse.ArgumentParser(description='Fine-tuning LoRA do Fav Lunar-4.0')
    parser.add_argument('--dataset', required=True, help='JSON exportado pelo AI Training ou JSONL')
    parser.add_argument('--epochs', type=float, default=3)
    parser.add_argument('--max-length', type=int, default=2048)
    args = parser.parse_args()
    dataset_path = Path(args.dataset)
    if not dataset_path.is_file():
        raise FileNotFoundError(f'Dataset não encontrado: {dataset_path}')
    examples = load_examples(dataset_path)
    print(f'Carregados {len(examples)} exemplos aprovados.')
    tokenizer = AutoTokenizer.from_pretrained(BASE_MODEL, trust_remote_code=True)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token
    model = AutoModelForCausalLM.from_pretrained(
        BASE_MODEL,
        torch_dtype=torch.bfloat16 if torch.cuda.is_available() and torch.cuda.is_bf16_supported() else (torch.float16 if torch.cuda.is_available() else torch.float32),
        device_map='auto' if torch.cuda.is_available() else None,
        trust_remote_code=True,
    )
    model.config.use_cache = False
    if hasattr(model, 'gradient_checkpointing_enable'):
        model.gradient_checkpointing_enable()
    lora = LoraConfig(
        task_type=TaskType.CAUSAL_LM, r=16, lora_alpha=32, lora_dropout=0.05,
        target_modules=['q_proj', 'k_proj', 'v_proj', 'o_proj', 'gate_proj', 'up_proj', 'down_proj'],
    )
    model = get_peft_model(model, lora)
    model.print_trainable_parameters()
    texts = []
    for item in examples:
        messages = [
            {'role': 'system', 'content': SYSTEM_PROMPT},
            {'role': 'user', 'content': item['prompt']},
            {'role': 'assistant', 'content': item['answer']},
        ]
        texts.append(tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=False))
    def tokenize(batch):
        return tokenizer(batch['text'], truncation=True, max_length=args.max_length)
    train_dataset = Dataset.from_dict({'text': texts}).map(tokenize, batched=True, remove_columns=['text'])
    training_args = TrainingArguments(
        output_dir=OUTPUT_DIR, num_train_epochs=args.epochs,
        per_device_train_batch_size=1, gradient_accumulation_steps=8,
        learning_rate=2e-4, warmup_ratio=0.05, weight_decay=0.01,
        logging_steps=5, save_strategy='epoch', save_total_limit=2,
        fp16=torch.cuda.is_available() and not torch.cuda.is_bf16_supported(),
        bf16=torch.cuda.is_available() and torch.cuda.is_bf16_supported(),
        gradient_checkpointing=True, optim='adamw_torch',
        report_to='none', remove_unused_columns=False,
    )
    trainer = Trainer(
        model=model, args=training_args, train_dataset=train_dataset,
        data_collator=DataCollatorForLanguageModeling(tokenizer=tokenizer, mlm=False),
    )
    trainer.train()
    Path(OUTPUT_DIR).mkdir(parents=True, exist_ok=True)
    model.save_pretrained(OUTPUT_DIR)
    tokenizer.save_pretrained(OUTPUT_DIR)
    print(f'Adaptador Fav Lunar salvo em: {OUTPUT_DIR}')
    print('Este artefato é um adaptador LoRA sobre o modelo-base; mantenha os avisos de licença do modelo-base.')

if __name__ == '__main__':
    main()
