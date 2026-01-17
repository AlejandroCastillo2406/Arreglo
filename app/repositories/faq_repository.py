from sqlalchemy.orm import Session
from app.models.faqs import Faq
from app.dto.faq_dto import FaqCreateDTO, FaqUpdateDTO

class FaqRepository:

    def __init__(self, db: Session):
        self.db = db

    def get_all(self):
        return self.db.query(Faq).all()

    def get_by_id(self, faq_id: int):
        return self.db.query(Faq).filter(Faq.id == faq_id).first()

    def create(self, data: FaqCreateDTO):
        faq = Faq(**data.dict())
        self.db.add(faq)
        self.db.commit()
        self.db.refresh(faq)
        return faq

    def update(self, faq: Faq, data: FaqUpdateDTO):
        for key, value in data.dict().items():
            setattr(faq, key, value)
        self.db.commit()
        self.db.refresh(faq)
        return faq

    def delete(self, faq: Faq):
        self.db.delete(faq)
        self.db.commit()
